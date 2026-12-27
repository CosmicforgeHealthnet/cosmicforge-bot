"""Regression tests for the one-shot collector's independent completion evidence."""
import importlib.util
import json
import os
import tempfile
from types import SimpleNamespace
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch

FILE = Path(__file__).resolve().parents[1] / "deploy/vps/production-diagnostics.py"
spec = importlib.util.spec_from_file_location("production_monitor", FILE)
diag = importlib.util.module_from_spec(spec)
spec.loader.exec_module(diag)

NOW = 1_000_000_000  # monotonic microseconds
START = NOW - 2_000_000
UNIT = diag.MONITOR_UNIT + ".service"


def event(**changes):
    return {"_PID": "1", "UNIT": UNIT, "JOB_TYPE": "start",
            "MESSAGE_ID": diag.SAMPLER_START_DONE, "JOB_RESULT": "done",
            "__MONOTONIC_TIMESTAMP": str(NOW - 300_000_000)} | changes


class SamplerTests(unittest.TestCase):
    def sample(self, journal_event=None, timer="active", **properties):
        props = {"Result": "success", "ExecMainStatus": "0", "ActiveState": "activating",
                 "SubState": "start", "ExecMainStartTimestampMonotonic": str(START),
                 "ExecMainExitTimestampMonotonic": "0"} | properties
        calls = []

        def command(*args, **kwargs):
            calls.append(args)
            if args[0].endswith("journalctl"):
                self.assertIn("--boot", args)
                self.assertIn("--lines=1", args)
                self.assertIn("_PID=1", args)
                self.assertIn("UNIT=" + UNIT, args)
                self.assertIn("JOB_TYPE=start", args)
                self.assertIn("MESSAGE_ID=" + diag.SAMPLER_START_DONE, args)
                self.assertIn("MESSAGE_ID=" + diag.SAMPLER_START_FAILED, args)
                self.assertEqual(kwargs.get("timeout"), 4)
                if isinstance(journal_event, Exception):
                    raise journal_event
                return json.dumps(journal_event)
            if args[-1].endswith(".timer"):
                return timer
            return "\n".join(f"{key}={value}" for key, value in props.items())

        with patch.object(diag, "command", side_effect=command), patch.object(
                diag.time, "monotonic_ns", return_value=NOW * 1000):
            return diag.sampler_state(), calls

    def test_self_observation_without_prior_terminal_event_is_not_completion(self):
        actual, _ = self.sample()
        self.assertEqual(actual["state"], "NO_COMPLETION")
        self.assertIsNone(actual["last_exit_status"])
        self.assertIsNone(actual["last_result"])

    def test_recent_manager_completion_is_independent_of_current_publication(self):
        actual, _ = self.sample(event())
        self.assertEqual(actual["state"], "RECENT_COMPLETION")
        self.assertEqual(actual["last_completion_age_seconds"], 300)
        self.assertEqual(actual["last_result"], "success")
        self.assertIsNone(actual["last_exit_status"])

    def test_latest_failure_does_not_fall_back_to_older_success(self):
        actual, _ = self.sample(event(MESSAGE_ID=diag.SAMPLER_START_FAILED, JOB_RESULT="failed"))
        self.assertEqual(actual["state"], "SERVICE_FAILED")
        self.assertIsNone(actual["last_exit_status"])

    def test_invalid_or_current_invocation_event_never_passes(self):
        for changes in ({"_PID":"2"}, {"UNIT":"other.service"}, {"JOB_TYPE":"stop"},
                        {"JOB_RESULT":"canceled"}, {"MESSAGE_ID":"private"},
                        {"__MONOTONIC_TIMESTAMP":str(START)}, {"__MONOTONIC_TIMESTAMP":str(NOW+1)},
                        {"__MONOTONIC_TIMESTAMP":["1","2"]}, {"JOB_RESULT":None}):
            with self.subTest(changes=changes):
                actual, _ = self.sample(event(**changes))
                self.assertEqual(actual["state"], "NO_COMPLETION")

    def test_stale_prior_success_and_unavailable_journal_do_not_pass(self):
        actual, _ = self.sample(event(__MONOTONIC_TIMESTAMP=str(NOW-421_000_000)))
        self.assertEqual(actual["state"], "STALE_COMPLETION")
        actual, _ = self.sample(subprocess.CalledProcessError(1,"journalctl"))
        self.assertEqual(actual["state"], "NO_COMPLETION")

    def test_timer_inactive_and_recorded_failure_override_previous_success(self):
        actual, calls = self.sample(event(), timer="inactive")
        self.assertEqual(actual["state"], "TIMER_INACTIVE")
        self.assertEqual(len(calls), 2)
        actual, calls = self.sample(event(), Result="exit-code", ExecMainStatus="203")
        self.assertEqual(actual["state"], "EXECUTION_REFUSED")
        self.assertEqual(len(calls), 2)

    def test_inactive_service_uses_actual_successful_exit(self):
        actual, calls = self.sample(event(), ActiveState="inactive", SubState="dead",
                                    ExecMainExitTimestampMonotonic=str(NOW-1_000_000))
        self.assertEqual(actual["state"], "RECENT_COMPLETION")
        self.assertEqual(actual["last_exit_status"], 0)
        self.assertEqual(len(calls), 2)
        actual, _ = self.sample(event(), ActiveState="inactive", SubState="dead",
                                ExecMainStatus="1", ExecMainExitTimestampMonotonic=str(NOW-1_000_000))
        self.assertEqual(actual["state"], "SERVICE_FAILED")

    def test_activating_without_main_start_must_not_pass(self):
        actual, calls = self.sample(event(), ExecMainStartTimestampMonotonic="0")
        self.assertEqual(actual["state"], "NO_COMPLETION")
        self.assertEqual(len(calls), 2)

    def test_rollback_subchecks_preserve_aggregate_review(self):
        for images, header, expected_images, expected_header in (
            (True, True, "PASS", "PASS"), (False, True, "REVIEW", "PASS"),
            (True, None, "PASS", "UNAVAILABLE"), (None, False, "UNAVAILABLE", "REVIEW")):
            with self.subTest(images=images, header=header), patch.object(
                diag, "deployment", return_value={"revision":"a"*40, "accepted_revision":True,
                                                  "rollback_images_present":images,
                                                  "platform_backup_header_verified":header}), patch.object(
                diag, "deployment_lock", return_value=None), patch.object(
                diag, "containers", return_value=[]), patch.object(
                diag, "metrics", return_value=None), patch.object(
                diag, "sampler_state", return_value=None), patch.object(
                diag, "private_file", return_value="a"*40):
                checks = diag.snapshot()["checks"]
                self.assertEqual(checks["rollback_images"], expected_images)
                self.assertEqual(checks["platform_backup_header"], expected_header)
                self.assertEqual(checks["rollback_inputs"], "PASS" if images is True and header is True else "REVIEW")


class RuntimeLogCoverageTests(unittest.TestCase):
    @staticmethod
    def counts(rate=0, protection=0):
        return {"sampled_lines":3, "error_lines":0, "warning_lines":0,
                "protection_review_lines":protection, "rate_limit_lines":rate}

    def aggregate(self, samples, running=None):
        running = running or [True] * len(samples)
        rows = [(str(i), "user-backend", {"running":flag}) for i, flag in enumerate(running)]
        rows.append(("not-in-scope", "bot-api", {"running":True}))
        def observe(label, action):
            self.assertEqual(label, "logs_user_backend")
            return action()
        with patch.object(diag, "log_counts", side_effect=lambda cid: samples[int(cid)]) as log:
            result = diag.runtime_log_counts(rows, observe)
        self.assertEqual(log.call_count, sum(running))
        self.assertEqual(set(result), {"user-backend"})
        return result["user-backend"]

    def test_multiple_containers_preserve_earlier_positive_evidence(self):
        for samples in ([self.counts(rate=1), self.counts(protection=2)],
                        [self.counts(protection=2), self.counts(rate=1)]):
            result = self.aggregate(samples)
            self.assertEqual(result["rate_limit_lines"], 1)
            self.assertEqual(result["protection_review_lines"], 2)
            self.assertEqual(result["sampled_lines"], 6)
            self.assertEqual(result["inventory_containers"], 2)
            self.assertEqual(result["sampled_containers"], 2)

    def test_partial_or_stopped_container_never_implies_zero(self):
        for samples, running in (([self.counts(rate=1), None], None),
                                  ([None, self.counts(rate=1)], None),
                                  ([self.counts(rate=1), self.counts()], [True, False])):
            result = self.aggregate(samples, running)
            self.assertEqual(result["rate_limit_lines"], 1)
            self.assertIsNone(result["protection_review_lines"])
            self.assertIsNone(result["error_lines"])
            self.assertEqual(result["sampled_containers"], 1)
            self.assertEqual(result["inventory_containers"], 2)

    def test_complete_zero_retains_zero_and_total_failure_unavailable(self):
        result = self.aggregate([self.counts(), self.counts()])
        self.assertEqual(result["rate_limit_lines"], 0)
        self.assertEqual(result["protection_review_lines"], 0)
        result = self.aggregate([None, {}])
        self.assertIsNone(result["sampled_lines"])
        self.assertIsNone(result["rate_limit_lines"])
        self.assertEqual(result["sampled_containers"], 0)


class BackupHeaderTests(unittest.TestCase):
    def test_denied_missing_and_empty_are_unavailable(self):
        with tempfile.TemporaryDirectory() as directory:
            with patch.object(diag, "BACKUPS", Path(directory) / "private"):
                self.assertEqual(diag.platform_backup_observation()["platform_backup_header_state"], "PATH_MISSING")
                diag.BACKUPS.mkdir()
                self.assertEqual(diag.platform_backup_observation()["platform_backup_header_state"], "NO_REGULAR_ARCHIVE")
                with patch.object(diag.os, "scandir", side_effect=PermissionError("private backup path")):
                    evidence = diag.platform_backup_observation()
                    self.assertEqual(evidence, {"platform_backup_header_verified": None,
                                                "platform_backup_age_seconds": None,
                                                "platform_backup_header_state": "READ_DENIED",
                                                "platform_backup_read_denied_stage": "DIRECTORY_ENUMERATION"})
                    self.assertNotIn("private", str(evidence))

    def test_read_denied_operation_class_is_bounded(self):
        from unittest.mock import MagicMock
        with tempfile.TemporaryDirectory() as directory:
            archive = Path(directory) / "platform-test.dump"
            archive.write_bytes(b"PGDMP")
            denied = PermissionError("private archive path or metadata")
            entry = MagicMock()
            entry.name = archive.name
            entry.is_file.return_value = True
            entry.stat.side_effect = denied
            scan = MagicMock()
            scan.__enter__.return_value = [entry]
            with patch.object(diag, "BACKUPS", Path(directory)):
                with patch.object(diag.os, "scandir", return_value=scan):
                    evidence = diag.platform_backup_observation()
                    self.assertEqual(evidence["platform_backup_read_denied_stage"], "ENTRY_METADATA")
                for target, operation in (("open", "ARCHIVE_OPEN"), ("fstat", "ARCHIVE_METADATA")):
                    with self.subTest(operation=operation), patch.object(diag.os, target, side_effect=denied):
                        evidence = diag.platform_backup_observation()
                        self.assertEqual(evidence["platform_backup_header_state"], "READ_DENIED")
                        self.assertEqual(evidence["platform_backup_read_denied_stage"], operation)
                        self.assertIsNone(evidence["platform_backup_header_verified"])
                        self.assertNotIn("private", str(evidence))
                # Use a wrapped real descriptor rather than skipping the
                # existing root ownership / mode / regular-file validation.
                real_fdopen = diag.os.fdopen
                real_fstat = diag.os.fstat
                def wrapped(fd, mode):
                    actual = real_fdopen(fd, mode)
                    wrapper = MagicMock()
                    wrapper.__enter__.return_value = wrapper
                    wrapper.__exit__.side_effect = lambda *args: actual.close()
                    wrapper.fileno.return_value = actual.fileno()
                    wrapper.read.side_effect = denied
                    return wrapper
                def owned(fd):
                    info = real_fstat(fd)
                    return SimpleNamespace(st_mode=0o100600, st_uid=0, st_mtime=info.st_mtime)
                with patch.object(diag.os, "fdopen", side_effect=wrapped), patch.object(diag.os, "fstat", side_effect=owned):
                    evidence = diag.platform_backup_observation()
                self.assertEqual(evidence["platform_backup_read_denied_stage"], "HEADER_READ")
                self.assertIsNone(evidence["platform_backup_header_verified"])
                self.assertNotIn("private", str(evidence))

    def test_ownership_mode_and_content_checks_unchanged(self):
        for header, owner, mode, state, verified in (
            (b"PGDMP", 0, 0o600, "HEADER_VERIFIED", True),
            (b"other", 0, 0o600, "INVALID_HEADER", False),
            (b"PGDMP", 10001, 0o600, "UNTRUSTED_ARCHIVE", None),
            (b"PGDMP", 0, 0o620, "UNTRUSTED_ARCHIVE", None),
        ):
            with self.subTest(state=state), tempfile.TemporaryDirectory() as directory:
                archive = Path(directory) / "platform-private-archive.dump"
                archive.write_bytes(header + b"private archive content")
                archive.chmod(mode)
                real_fstat = os.fstat

                def fake_fstat(fd):
                    info = real_fstat(fd)
                    return SimpleNamespace(st_mode=info.st_mode, st_uid=owner, st_mtime=info.st_mtime)

                with patch.object(diag, "BACKUPS", Path(directory)), patch.object(diag.os, "fstat", side_effect=fake_fstat):
                    evidence = diag.platform_backup_observation()
                self.assertEqual(evidence["platform_backup_header_state"], state)
                self.assertIs(evidence["platform_backup_header_verified"], verified)
                self.assertIsNone(evidence["platform_backup_read_denied_stage"])
                self.assertNotIn("private", str(evidence))

    def test_symlink_is_not_a_regular_archive(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / "outside.dump"
            target.write_bytes(b"PGDMP")
            (Path(directory) / "platform-link.dump").symlink_to(target)
            with patch.object(diag, "BACKUPS", Path(directory)):
                self.assertEqual(diag.platform_backup_observation()["platform_backup_header_state"], "NO_REGULAR_ARCHIVE")


if __name__ == "__main__":
    unittest.main()
