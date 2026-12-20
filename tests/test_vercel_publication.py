"""Regression coverage for the gated Vercel publication contract."""
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

SPEC = importlib.util.spec_from_file_location(
    "publish_portals", Path(__file__).resolve().parents[1] / "deploy/vps/publish_portals.py"
)
publisher = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(publisher)


class StagingPolicyTests(unittest.TestCase):
    def setUp(self):
        self.project = publisher.PORTALS["user"][0]
        self.sha = "a" * 40
        self.deployment = "dpl_new"
        self.ready = {
            "id": self.deployment, "projectId": self.project, "target": "production",
            "readyState": "READY", "gitSource": {
                "type": "github", "repoId": publisher.REPO_ID, "sha": self.sha,
            },
        }
        self.project_config = {
            "id": self.project, "accountId": publisher.TEAM,
            "autoAssignCustomDomains": False, "rootDirectory": "frontends/user-frontend",
            "name": "cosmicforge-bot-user",
            "link": {"type": "github", "productionBranch": "main", "repoId": publisher.REPO_ID},
        }

    def wait(self):
        with patch.object(publisher, "vercel", side_effect=[self.ready, self.project_config]) as api:
            publisher.wait_ready("user", self.project, self.deployment, self.sha)
            self.assertEqual(api.call_count, 2)

    def test_ready_response_can_omit_project_setting(self):
        self.wait()

    def test_explicit_false_is_accepted(self):
        self.ready["autoAssignCustomDomains"] = False
        self.wait()

    def test_explicit_true_or_null_is_refused(self):
        for value in (True, None):
            self.ready["autoAssignCustomDomains"] = value
            with self.subTest(value=value), self.assertRaises(RuntimeError):
                self.wait()

    def test_project_policy_must_still_be_explicitly_false(self):
        self.project_config["autoAssignCustomDomains"] = True
        with self.assertRaises(RuntimeError):
            self.wait()

    def test_wrong_revision_is_refused(self):
        self.ready["gitSource"]["sha"] = "b" * 40
        with self.assertRaises(RuntimeError):
            self.wait()

    def test_wrong_deployment_is_refused(self):
        self.ready["id"] = "dpl_other"
        with self.assertRaises(RuntimeError):
            self.wait()

    def test_alias_drift_is_refused(self):
        projects = {"user": publisher.PORTALS["user"]}
        baseline = {"app.cftradex.com": "dpl_old"}
        with patch.object(publisher, "vercel", return_value={"id": self.deployment, "projectId": self.project}):
            with self.assertRaises(RuntimeError):
                publisher.require_unchanged_aliases(projects, baseline)

    def test_unchanged_aliases_pass(self):
        projects = {"user": publisher.PORTALS["user"]}
        baseline = {"app.cftradex.com": "dpl_old"}
        with patch.object(publisher, "vercel", return_value={"id": "dpl_old", "projectId": self.project}):
            publisher.require_unchanged_aliases(projects, baseline)

    def test_wrong_alias_ownership_is_refused(self):
        with patch.object(publisher, "vercel", return_value={"id": "dpl_old", "projectId": "other"}):
            with self.assertRaises(RuntimeError):
                publisher.production_alias_targets({"user": publisher.PORTALS["user"]})

    def test_only_not_found_is_treated_as_unassigned(self):
        projects = {"user": publisher.PORTALS["user"]}
        for code in (404, 403):
            error = HTTPError("https://api.vercel.com/", code, "", {}, None)
            with self.subTest(code=code), patch.object(publisher, "vercel", side_effect=error):
                if code == 404:
                    self.assertEqual(publisher.production_alias_targets(projects), {"app.cftradex.com": None})
                else:
                    with self.assertRaises(HTTPError):
                        publisher.production_alias_targets(projects)
