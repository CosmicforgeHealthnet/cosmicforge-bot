"""Public diagnostic logs must expose only fixed status evidence."""
import contextlib
from datetime import datetime, timezone
import io
import json
import os
from pathlib import Path
import tempfile
import textwrap
import unittest
from unittest.mock import Mock, patch


WORKFLOW = Path(__file__).resolve().parents[1] / ".github/workflows/production-diagnostics.yml"
REQUIRED = ("accepted_revision", "containers", "container_revisions", "runtime", "live_entries_closed",
            "postgresql", "runtime_database", "stable_observation_window", "protection_and_lineage")
OPTIONAL = ("market_data", "reconciliation", "rollback_inputs", "rollback_images",
            "platform_backup_header", "resources", "periodic_monitor")


class DiagnosticEvidenceTests(unittest.TestCase):
    def execute_read(self, event, deployment_conclusion="success"):
        python = WORKFLOW.read_text().split("shell: python\n        run: |\n", 1)[1]
        code = compile(textwrap.dedent(python), "diagnostic-read", "exec")
        repo = "CosmicforgeHealthnet/cosmicforge-bot"
        serving, main = "b" * 40, "a" * 40
        report = {"schema": "cftradex.production-diagnostics/1", "revision": serving, "observed_at_unix": 123,
                  "source": "PERIODIC_SERVICE", "checks": dict.fromkeys(REQUIRED + OPTIONAL, "PASS")}
        reader = Mock()
        reader.open.side_effect = [io.BytesIO(b'{"value":"test-token"}'), io.BytesIO(json.dumps(report).encode())]
        runs = {"workflow_runs": [{"id": 11, "head_sha": serving, "head_branch": "main", "event": "push",
                                   "head_repository": {"full_name": repo}}]}
        jobs = {"jobs": [{"name": "Deploy tested main revision to VPS", "head_sha": serving,
                          "status": "completed", "conclusion": deployment_conclusion}]}
        with tempfile.TemporaryDirectory() as directory:
            env = {"GITHUB_STEP_SUMMARY": str(Path(directory) / "summary"), "EXPECTED_REVISION": main,
                   "GITHUB_EVENT_NAME": event, "GITHUB_REPOSITORY": repo,
                   "ACTIONS_ID_TOKEN_REQUEST_URL": "https://example.test/oidc?test=1",
                   "ACTIONS_ID_TOKEN_REQUEST_TOKEN": "test-identity"}
            stdout = io.StringIO()
            error = None
            with (patch.dict(os.environ, env), contextlib.redirect_stdout(stdout),
                  patch("urllib.request.build_opener", return_value=reader), patch("time.time", return_value=123),
                  patch("time.monotonic", side_effect=[0, 0, 500]), patch("time.sleep"),
                  patch("subprocess.check_output", side_effect=[json.dumps(runs), json.dumps(jobs)]) as github):
                try:
                    exec(code, {})
                except SystemExit as exc:
                    error = str(exc)
            return stdout.getvalue(), error, github

    def test_schedule_verifies_the_accepted_serving_sha_when_main_is_in_ci(self):
        output, error, github = self.execute_read("schedule")
        self.assertIsNone(error)
        self.assertIn(f"GitHub main at scheduled trigger: {'a' * 40}", output)
        self.assertIn(f"Revision: {'b' * 40}", output)
        self.assertIn(f"head_sha={'b' * 40}&branch=main", github.call_args_list[0].args[0][-1])
        self.assertNotIn("test-token", output)

    def test_schedule_rejects_an_unaccepted_serving_sha(self):
        output, error, _ = self.execute_read("schedule", "failure")
        self.assertIn("No successful supervised deployment", error)
        self.assertNotIn("closed LIVE entry evidence", output)

    def test_explicit_and_automatic_checks_require_the_requested_sha(self):
        for event in ("workflow_dispatch", "workflow_run"):
            with self.subTest(event=event):
                _, error, github = self.execute_read(event)
                self.assertIn("did not match the approved revision", error)
                github.assert_not_called()

    def execute_verdict(self, report):
        # Exercise the actual inline verdict code without OIDC or network access.
        python = WORKFLOW.read_text().split("shell: python\n        run: |\n", 1)[1]
        verdict = textwrap.dedent(python).split('checks = report["checks"]\n', 1)[1]
        code = compile('checks = report["checks"]\n' + verdict, "diagnostic-verdict", "exec")
        with tempfile.TemporaryDirectory() as directory:
            summary = Path(directory) / "summary"
            stdout = io.StringIO()
            error = None
            with patch.dict(os.environ, {"GITHUB_STEP_SUMMARY": str(summary)}), contextlib.redirect_stdout(stdout):
                try:
                    exec(code, {"report": report, "expected": "a" * 40, "os": os,
                                "datetime": datetime, "timezone": timezone})
                except SystemExit as exc:
                    error = str(exc)
            return stdout.getvalue(), summary.read_text(), error

    def test_sanitized_evidence_and_optional_warning(self):
        report = {"observed_at_unix": 1798329427, "source": "PERIODIC_SERVICE",
                  "checks": dict.fromkeys(REQUIRED + OPTIONAL, "PASS"),
                  "platform_backup_header_state": "READ_DENIED", "platform_backup_read_denied_stage": "ARCHIVE_OPEN",
                  "demo_configured": "CLOSED",
                  "demo_effective": "SECRET", "sqlite_quick_check_state": "BUDGET_INTERRUPTED"}
        report["checks"].update({"market_data": "REVIEW", "reconciliation": "SECRET",
                                 "rollback_inputs": "REVIEW", "rollback_images": "PASS",
                                 "platform_backup_header": "UNAVAILABLE", "PRIVATE_KEY": "PASS"})
        stdout, summary, error = self.execute_verdict(report)
        self.assertIsNone(error)
        for output in (stdout, summary):
            self.assertIn("Source: PERIODIC_SERVICE", output)
            self.assertIn("market_data: REVIEW", output)
            self.assertIn("reconciliation: UNAVAILABLE", output)
            self.assertIn("rollback_images: PASS", output)
            self.assertIn("platform_backup_header: UNAVAILABLE", output)
            self.assertIn("Platform backup header state: READ_DENIED", output)
            self.assertIn("Platform backup read denied stage: ARCHIVE_OPEN", output)
            self.assertIn("System DEMO configuration: CLOSED", output)
            self.assertIn("Effective system DEMO submission: UNAVAILABLE", output)
            self.assertIn("Runtime SQLite integrity observation: BUDGET_INTERRUPTED", output)
            self.assertNotIn("SECRET", output)
            self.assertNotIn("PRIVATE_KEY", output)
        self.assertIn("administrator review: market_data, reconciliation", stdout)

    def test_denial_stage_never_leaks_unknown_or_unrelated_values(self):
        for reason, stage in (("READ_DENIED", "PRIVATE_VALUE"), ("HEADER_VERIFIED", "ARCHIVE_OPEN"),
                              ("READ_DENIED", None)):
            with self.subTest(reason=reason, stage=stage):
                report = {"observed_at_unix": 1798329427, "source": "PERIODIC_SERVICE",
                          "platform_backup_header_state": reason, "platform_backup_read_denied_stage": stage,
                          "checks": dict.fromkeys(REQUIRED + OPTIONAL, "PASS")}
                stdout, summary, error = self.execute_verdict(report)
                self.assertIsNone(error)
                self.assertIn("Platform backup read denied stage: UNAVAILABLE", stdout)
                self.assertIn("Platform backup read denied stage: UNAVAILABLE", summary)
                self.assertNotIn("PRIVATE_VALUE", stdout + summary)

    def test_required_gate_remains_fail_closed(self):
        report = {"observed_at_unix": 1798329427, "source": "PRIVATE_VALUE", "platform_backup_header_state": "PRIVATE_VALUE",
                  "checks": dict.fromkeys(REQUIRED + OPTIONAL, "PASS")}
        del report["checks"]["live_entries_closed"]
        stdout, summary, error = self.execute_verdict(report)
        self.assertIn("live_entries_closed", error)
        self.assertIn("live_entries_closed: UNAVAILABLE", summary)
        self.assertIn("Source: UNAVAILABLE", stdout)
        self.assertIn("Platform backup header state: UNAVAILABLE", stdout)
        self.assertNotIn("PRIVATE_VALUE", stdout + summary)
        self.assertNotIn("closed LIVE entry evidence", stdout)


if __name__ == "__main__":
    unittest.main()
