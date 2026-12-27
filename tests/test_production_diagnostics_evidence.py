"""Public diagnostic logs must expose only fixed status evidence."""
import contextlib
from datetime import datetime, timezone
import io
import os
from pathlib import Path
import tempfile
import textwrap
import unittest
from unittest.mock import patch


WORKFLOW = Path(__file__).resolve().parents[1] / ".github/workflows/production-diagnostics.yml"
REQUIRED = ("accepted_revision", "containers", "container_revisions", "runtime", "live_entries_closed",
            "postgresql", "runtime_database", "stable_observation_window", "protection_and_lineage")
OPTIONAL = ("market_data", "reconciliation", "rollback_inputs", "rollback_images",
            "platform_backup_header", "resources", "periodic_monitor")


class DiagnosticEvidenceTests(unittest.TestCase):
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
                  "platform_backup_header_state": "READ_DENIED", "demo_configured": "CLOSED",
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
            self.assertIn("System DEMO configuration: CLOSED", output)
            self.assertIn("Effective system DEMO submission: UNAVAILABLE", output)
            self.assertIn("Runtime SQLite integrity observation: BUDGET_INTERRUPTED", output)
            self.assertNotIn("SECRET", output)
            self.assertNotIn("PRIVATE_KEY", output)
        self.assertIn("administrator review: market_data, reconciliation", stdout)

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
