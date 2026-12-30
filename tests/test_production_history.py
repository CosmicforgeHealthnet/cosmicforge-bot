"""Offline synthetic regression tests; never read real history or holdouts."""
from datetime import datetime, timezone
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from types import SimpleNamespace

SOURCE = Path(__file__).resolve().parents[1] / "scripts" / "inspect_production_history.py"
spec = importlib.util.spec_from_file_location("production_history", SOURCE)
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)
END = int(datetime(2026, 12, 27, 8, 0, tzinfo=timezone.utc).timestamp())
DAY = datetime.fromtimestamp(END, timezone.utc).date()


def fixture(stamp=END-300, source="PERIODIC_SERVICE", revision="a"*40, **extra):
    return {"schema": audit.SCHEMA, "observed_at_unix": stamp, "source": source,
            "deployment":{"revision":revision, "private":"do-not-export"},
            "checks":dict.fromkeys(audit.CHECKS, "PASS"),
            "runtime":{"uptime_seconds":5000,"cycles_completed":90},
            "postgresql":{"commits_total":1000,"open_critical_alerts":0},
            "containers":{"bot-trading":[{"restarts":1}]},
            "runtime_logs":{"bot-trading":{"rate_limit_lines":0,"protection_review_lines":0}},
            **extra}


def projected(**kwargs):
    return audit.project(fixture(**kwargs), DAY)


class HistoryTests(unittest.TestCase):
    def test_duplicates_supervised_samples_and_gaps(self):
        a = projected(stamp=END-1500)
        b = projected(stamp=END-300)
        c = projected(stamp=END-900, source="SUPERVISED_RELEASE")
        result = audit.summarize([a,a,b,c], END-1800, END)
        self.assertEqual(result["duplicate_records"],1)
        self.assertEqual(result["stable_accepted_periodic_timestamps"],2)
        self.assertEqual(result["source_counts"]["SUPERVISED_RELEASE"],1)
        self.assertEqual(result["visible_gaps"][0]["seconds"],1200)
        self.assertEqual(result["acceptance"],"NOT_CERTIFIED")
        self.assertNotIn("do-not-export",json.dumps(result))

    def test_conflicting_or_ambiguous_stamps_are_not_coverage(self):
        a = projected()
        b = projected(runtime={"uptime_seconds":1})
        c = projected(revision="b"*40)
        r = audit.summarize([a,b,c], END-600, END)
        self.assertEqual(r["conflicting_keys"],1)
        self.assertEqual(r["ambiguous_periodic_timestamps"],1)
        self.assertEqual(r["stable_accepted_periodic_timestamps"],0)
        r = audit.summarize([a,c], END-600, END)
        self.assertEqual(r["stable_accepted_periodic_timestamps"],0)

    def test_unknown_provenance_and_unstable_samples_are_not_eligible(self):
        a = projected(source="private")
        b = projected(stamp=END-600, checks={"accepted_revision":"PASS","stable_observation_window":"REVIEW"})
        c = projected(stamp=END-900, revision="not-a-sha")
        r = audit.summarize([a,b,c], END-1200, END)
        self.assertEqual(r["source_counts"]["UNAVAILABLE"],1)
        self.assertEqual(r["stable_accepted_periodic_timestamps"],0)
        self.assertEqual(r["all_required_pass_periodic"],0)
        self.assertNotIn("private",json.dumps(r))

    def test_reset_and_backoff_indicators_do_not_claim_incidents(self):
        a = projected(stamp=END-600)
        b = projected(revision="b"*40, runtime={"uptime_seconds":3,"cycles_completed":1},
                      postgresql={"commits_total":1,"open_critical_alerts":3},
                      containers={"bot-trading":[{"restarts":0}]},
                      runtime_logs={"bot-trading":{"rate_limit_lines":200,"protection_review_lines":2}})
        r = audit.summarize([a,b], END-900, END)
        for key in ("revision_changes","runtime_uptime_decreased","scheduler_counter_decreased",
                    "postgres_counter_decrease_commits_total","container_restart_total_changed_bot-trading"):
            self.assertEqual(r["transition_indicators"][key],1)
        self.assertEqual(r["rate_backoff_observation_count"],1)
        self.assertEqual(r["protection_review_observation_count"],1)
        self.assertEqual(r["observations_with_open_critical_alerts"],1)
        self.assertEqual(r["acceptance"],"NOT_CERTIFIED")

    def test_missing_log_values_do_not_prove_no_warning(self):
        absent = projected(stamp=END-900, runtime_logs={})
        zero = projected(stamp=END-600, runtime={"market_data":"COLLECTING"},
                         containers={name:[{"running":True}] for name in audit.LOG_SERVICES},
                         runtime_logs={name:{"rate_limit_lines":0,"protection_review_lines":0}
                                       for name in ("bot-trading","ops-tick","user-backend",
                                                    "admin-backend","healthcheck")})
        positive = projected(runtime_logs={"bot-trading":{"rate_limit_lines":2,
                                                         "protection_review_lines":3}})
        self.assertIsNone(absent["backoff"])
        self.assertIsNone(absent["protection_review"])
        self.assertIs(zero["backoff"],False)
        self.assertIs(zero["protection_review"],False)
        r = audit.summarize([absent,zero,positive],END-1200,END)
        self.assertEqual(r["rate_backoff_observation_count"],1)
        self.assertEqual(r["rate_backoff_observation_unavailable"],1)
        self.assertEqual(r["protection_review_observation_count"],1)
        self.assertEqual(r["protection_review_observation_unavailable"],1)

    def test_legacy_multi_container_zero_does_not_prove_warning_absence(self):
        logs = {name: {"rate_limit_lines":0,"protection_review_lines":0}
                for name in audit.LOG_SERVICES}
        inventory = {name: [{"running":True}] for name in audit.LOG_SERVICES}
        inventory["user-backend"].append({"running":True})
        row = projected(runtime={"market_data":"COLLECTING"},
                        runtime_logs=logs, containers=inventory)
        self.assertIsNone(row["backoff"])
        self.assertIsNone(row["protection_review"])
        # Positive evidence survives even when another replica is unavailable.
        logs["user-backend"]["protection_review_lines"] = 1
        self.assertIs(projected(runtime_logs=logs, containers=inventory)["protection_review"], True)

    def test_complete_multi_container_counts_are_not_rejected_as_legacy(self):
        logs = {name: {"rate_limit_lines":0,"protection_review_lines":0}
                for name in audit.LOG_SERVICES}
        inventory = {name: [{"running":True}] for name in audit.LOG_SERVICES}
        inventory["user-backend"].append({"running":True})
        logs["user-backend"].update(inventory_containers=2, sampled_containers=2)
        row = projected(runtime={"market_data":"COLLECTING"},
                        runtime_logs=logs, containers=inventory)
        self.assertIs(row["backoff"], False)
        self.assertIs(row["protection_review"], False)
        logs["user-backend"]["sampled_containers"] = 1
        self.assertIsNone(projected(runtime={"market_data":"COLLECTING"},
                                   runtime_logs=logs, containers=inventory)["backoff"])

    def test_only_bounded_new_backup_and_trade_gate_evidence(self):
        old = projected(stamp=END-600, deployment={"revision":"a"*40,
                                                  "platform_backup_header_state":"READ_DENIED"})
        current = projected(deployment={"revision":"a"*40,"platform_backup_header_state":"READ_DENIED",
                                        "platform_backup_read_denied_stage":"DIRECTORY_ENUMERATION"},
                            runtime={"demo_config_enabled":False,"demo_system_gate":False},
                            runtime_database={"sqlite_quick_check_state":"VERIFIED"})
        invalid = projected(stamp=END-900, deployment={"revision":"a"*40,
                            "platform_backup_header_state":"HEADER_VERIFIED",
                            "platform_backup_read_denied_stage":"PRIVATE_VALUE"},
                            runtime={"demo_config_enabled":0,"demo_system_gate":"false"})
        r = audit.summarize([old,current,current,invalid],END-1200,END)
        self.assertEqual(r["backup_header_state_counts"],{"READ_DENIED":2,"HEADER_VERIFIED":1})
        self.assertEqual(r["backup_read_denied_stage_counts"],{"UNAVAILABLE":1,"DIRECTORY_ENUMERATION":1})
        self.assertEqual(r["demo_configured_counts"],{"UNAVAILABLE":2,"CLOSED":1})
        self.assertEqual(r["demo_effective_counts"],{"UNAVAILABLE":2,"CLOSED":1})
        self.assertEqual(r["sqlite_integrity_state_counts"],{"UNAVAILABLE":2,"VERIFIED":1})
        self.assertNotIn("PRIVATE_VALUE",json.dumps(r))

    def test_empty_even_full_coverage_never_certifies(self):
        empty = audit.summarize([], END-7*86400, END)
        self.assertEqual(empty["visible_gaps"][0]["seconds"],7*86400)
        full = audit.summarize([projected(stamp=END-i*300) for i in (0,1,2)],END-600,END)
        self.assertFalse(full["visible_gaps"])
        self.assertEqual(full["acceptance"],"NOT_CERTIFIED")

    def test_file_bounded_and_date_validated(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            day = directory/(DAY.isoformat()+".jsonl")
            day.write_text(json.dumps(fixture())+"\n"+json.dumps(fixture(stamp=END-86400))+"\n"
                           +"invalid\n"+json.dumps(fixture()))
            rows, issues = audit.read_history(directory, END-600, END)
            self.assertEqual(len(rows),1)
            self.assertEqual(issues,{"INVALID_RECORD":2,"PARTIAL_LINE":1})
            self.assertEqual(len(list(directory.iterdir())),1)
            day.unlink()
            target=directory/"other.jsonl"
            target.write_text(json.dumps(fixture())+"\n")
            day.symlink_to(target)
            rows, issues = audit.read_history(directory,END-600,END)
            self.assertFalse(rows)
            self.assertEqual(issues,{"UNREADABLE_DAY":1})
            self.assertTrue(target.exists())

    def test_full_28_day_synthetic_history_still_does_not_certify(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            batches = {}
            for stamp in range(END-28*86400, END+1, 300):
                date = datetime.fromtimestamp(stamp, timezone.utc).date().isoformat()
                batches.setdefault(date, []).append(json.dumps(fixture(stamp=stamp))+"\n")
            for day, rows in batches.items():
                (directory/(day+".jsonl")).write_text("".join(rows))
            report = audit.audit(directory, END)
            self.assertEqual(report["read_issues_28d"],{})
            for days in (7,28):
                result=report["windows"][str(days)]
                self.assertEqual(result["stable_accepted_periodic_timestamps"],days*288+1)
                self.assertFalse(result["visible_gaps"])
                self.assertEqual(result["acceptance"],"NOT_CERTIFIED")

    def test_oversize_line_is_not_parsed(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/(DAY.isoformat()+".jsonl")
            path.write_bytes(b"x"*(audit.MAX_LINE+1)+b"\n")
            rows, issues=audit.read_history(Path(tmp),END-600,END)
            self.assertFalse(rows)
            self.assertEqual(issues,{"DAY_ROW_OR_LINE_LIMIT":1})

    def test_changed_day_does_not_contribute_stable_coverage(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/(DAY.isoformat()+".jsonl")
            path.write_text(json.dumps(fixture())+"\n")
            original=audit.os.fstat
            calls=0
            def fstat(fd):
                nonlocal calls
                before=original(fd); calls+=1
                return (before if calls==1 else SimpleNamespace(st_size=before.st_size+1,
                         st_mtime_ns=before.st_mtime_ns))
            with patch.object(audit.os,"fstat",side_effect=fstat):
                rows,issues=audit.read_history(Path(tmp),END-600,END)
            self.assertFalse(rows)
            self.assertEqual(issues,{"DAY_CHANGED_DURING_READ":1})


if __name__ == "__main__":
    unittest.main()
