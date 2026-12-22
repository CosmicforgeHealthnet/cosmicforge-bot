"""Regression coverage for the gated Vercel publication contract."""
import importlib.util
import io
from pathlib import Path
import unittest
from unittest.mock import MagicMock, patch
from urllib.error import HTTPError

SPEC = importlib.util.spec_from_file_location(
    "publish_portals", Path(__file__).resolve().parents[1] / "deploy/vps/publish_portals.py"
)
publisher = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(publisher)


class PortalAssetTests(unittest.TestCase):
    def test_api_address_can_live_in_a_same_origin_modulepreload(self):
        html = (b'<script type="module" src="/assets/main-a.js"></script>'
                b'<link rel="modulepreload" href="/assets/client-b.js">')
        with patch.object(publisher, "asset", side_effect=[
                html, b"const entry = true;", b'const api = "https://api.cftradex.com";']) as fetch:
            publisher.check_portal("user")
        self.assertEqual([call.args[0] for call in fetch.call_args_list], [
            "https://app.cftradex.com/",
            "https://app.cftradex.com/assets/main-a.js",
            "https://app.cftradex.com/assets/client-b.js",
        ])

    def test_external_or_unrecognized_preload_is_never_fetched(self):
        html = (b'<script type="module" src="/assets/main-a.js"></script>'
                b'<link rel="modulepreload" href="https://other.invalid/client.js">')
        with patch.object(publisher, "asset", return_value=html) as fetch:
            with self.assertRaisesRegex(RuntimeError, "Unrecognized entry module"):
                publisher.check_portal("user")
        self.assertEqual(fetch.call_count, 1)


class RemoteAdminGatewayTests(unittest.TestCase):
    origin = "https://admin.cftradex.com"
    url = "https://admin-api.cftradex.com/api/v1/admin-auth/login"

    def good(self):
        return {"Access-Control-Allow-Origin": self.origin, "Access-Control-Allow-Credentials": "true"}

    def preflight(self, **overrides):
        response = MagicMock()
        response.__enter__.return_value = response
        response.url, response.status = self.url, 200
        response.headers = {**self.good(), "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                            "Access-Control-Allow-Headers": "Content-Type, X-CSRF-Token", **overrides}
        return response

    def rejection(self, code=422, **overrides):
        return HTTPError(self.url, code, "test", {**self.good(), **overrides}, io.BytesIO(b""))

    def test_exact_login_request_and_credentialless_rejection(self):
        with patch.object(publisher, "urlopen", side_effect=[self.preflight(), self.rejection()]) as http:
            publisher.check_admin_login(self.url, self.origin)
        options, post = [c.args[0] for c in http.call_args_list]
        self.assertEqual(options.get_method(), "OPTIONS")
        self.assertEqual(options.get_header("Access-control-request-method"), "POST")
        self.assertEqual(post.get_method(), "POST")
        self.assertEqual(post.data, b"")
        self.assertIsNone(post.get_header("Cookie"))
        self.assertIsNone(post.get_header("Authorization"))

    def test_login_without_expected_cors_or_with_cookie_is_rejected(self):
        for headers in ({"Access-Control-Allow-Origin": "*"},
                        {"Access-Control-Allow-Headers": "*"},
                        {"Access-Control-Allow-Credentials": "false"}, {"Set-Cookie": "bad"}):
            with self.subTest(headers=headers), patch.object(publisher, "urlopen", return_value=self.preflight(**headers)):
                with self.assertRaises(RuntimeError):
                    publisher.check_admin_login(self.url, self.origin)
            with self.subTest(headers=headers), patch.object(publisher, "urlopen", side_effect=[
                    self.preflight(), self.rejection(**headers)]):
                # The actual rejection need not repeat preflight-only Allow-Headers.
                if "Access-Control-Allow-Headers" not in headers:
                    with self.assertRaises(RuntimeError):
                        publisher.check_admin_login(self.url, self.origin)

    def test_public_gateway_runs_admin_positive_and_cross_realm_negative_probes(self):
        def denied(req, **_):
            status = 404 if (req.full_url.startswith("https://api.cftradex.com/api/v1/admin-auth/")
                             or req.full_url.startswith("https://admin-api.cftradex.com/api/v1/auth/")) else 403
            raise HTTPError(req.full_url, status, "denied", {}, io.BytesIO(b""))
        with patch.object(publisher, "check_csrf"), patch.object(publisher, "check_session_boundary") as boundary, \
             patch.object(publisher, "urlopen", side_effect=denied) as http:
            publisher.check_gateway()
            self.assertEqual(boundary.call_count, 2)
            boundary.assert_any_call(admin=True)
            self.assertEqual(http.call_count, 5)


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
