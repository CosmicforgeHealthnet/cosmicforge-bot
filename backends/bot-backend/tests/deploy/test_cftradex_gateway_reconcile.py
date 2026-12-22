"""Shared VPS gateway changes must retain auth isolation and preserve other apps."""
import hashlib
import importlib.util
import ipaddress
from pathlib import Path
import runpy
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[4]
HELPER = ROOT / "deploy/vps/reconcile-gateway.py"
spec = importlib.util.spec_from_file_location("reconcile_gateway", HELPER)
gateway = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gateway)
ARCHIVE = runpy.run_path(str(ROOT / "docs/archives/deployment/portal-gateway.py.txt"), run_name="gateway_fixture")


def previous_config(cidr=None):
    return ARCHIVE["routes"](ipaddress.ip_network(cidr) if cidr else None)


class GatewayTests(unittest.TestCase):
    def test_exact_signed_helper_and_canonical_map(self):
        release = (ROOT / "deploy/vps/release.sh").read_text()
        self.assertIn(hashlib.sha256(HELPER.read_bytes()).hexdigest(), release)
        zones = (ROOT / "deploy/vps/nginx-zones.conf").read_text()
        self.assertIn(gateway.NEW, zones)
        self.assertEqual(release.count("  reconcile_website_gateway\n"), 1)
        self.assertTrue(release.endswith("reconcile_website_gateway\n"))

    def test_replace_only_old_cftradex_map_and_idempotent(self):
        other = "\nserver { server_name another.cosmicforge.example; }\n"
        previous = other + gateway.OLD + other
        updated = gateway.rewrite(previous)
        self.assertEqual(updated, other + gateway.NEW + other)
        self.assertEqual(gateway.rewrite(updated), updated)

    def test_refuse_unknown_or_duplicate_map(self):
        for config in ("", gateway.OLD + "\n" + gateway.OLD,
                       gateway.OLD.replace("default 1;", "default 0;")):
            with self.assertRaises(ValueError):
                gateway.rewrite(config)

    def test_exact_legacy_admin_acl_is_replaced_and_other_routes_unchanged(self):
        for cidr in (None, "8.8.8.8/32", "8.8.8.0/24"):
            old = previous_config(cidr)
            with self.subTest(cidr=cidr):
                # Exercise the actual archived gateway generator, not a simplified vhost.
                old_acl = "deny all;" if cidr is None else f"allow {cidr};\ndeny all;"
                expected = gateway.rewrite(old).replace(old_acl + "\n\nlocation /admin-api/api/admin/",
                                                       gateway.ADMIN_ACCESS + "\n\nlocation /admin-api/api/admin/")
                new = gateway.reconcile(old)
                self.assertEqual(new, expected)
                self.assertEqual(gateway.reconcile(new), new)
                self.assertIn(gateway.ADMIN_GUARD, new)
                self.assertIn("limit_req zone=cosmicforge_vps_auth burst=10 nodelay;", new)
                self.assertNotIn(old_acl, new)

    def test_unrecognized_admin_access_policy_is_refused(self):
        old = previous_config("8.8.8.8/32")
        for config in (old.replace("deny all;", "allow all;"),
                       old.replace("deny all;", "allow 8.8.4.4/32;\ndeny all;"),
                       old.replace("allow 8.8.8.8/32;", "allow 0.0.0.0/0;"),
                       old.replace(gateway.ADMIN_GUARD, "# missing guard"),
                       old.replace("limit_req zone=cosmicforge_vps_auth burst=10 nodelay;", "# removed limiter"),
                       old.replace('"https://admin.cftradex.com" 0;', '"https://evil.invalid" 0;'),
                       old.replace("server_name admin-api.cftradex.com;", "server_name other.invalid;")):
            with self.subTest(config=config[:80]), self.assertRaises(ValueError):
                gateway.reconcile(config)

    def test_positive_and_negative_probe(self):
        good = {"access-control-allow-origin": [gateway.ORIGIN]}
        preflight = {**good, "access-control-allow-methods": ["POST"],
                     "access-control-allow-headers": ["content-type"]}
        with patch.object(gateway, "request", side_effect=[
            (200, good), (200, preflight), (403, {}), (403, {})
        ]) as request:
            gateway.probe()
            self.assertEqual(request.call_count, 4)
        with patch.object(gateway, "request", return_value=(403, {})):
            with self.assertRaises(ValueError):
                gateway.probe()
        with patch.object(gateway, "request", side_effect=[
            (200, good), (200, preflight), (200, {}), (403, {})
        ]):
            with self.assertRaises(ValueError):
                gateway.probe()

    def test_admin_login_and_session_boundary(self):
        good = {"access-control-allow-origin": [gateway.ADMIN_ORIGIN],
                "access-control-allow-credentials": ["true"]}
        preflight = {**good, "access-control-allow-methods": ["GET, POST, OPTIONS"],
                     "access-control-allow-headers": ["content-type, x-csrf-token"]}
        responses = [(200, good), (200, preflight), (422, good), (401, good), (401, good),
                     (403, {}), (403, {}), (404, {})]
        with patch.object(gateway, "request", side_effect=responses) as request:
            gateway.probe_admin()
            self.assertEqual(request.call_count, 8)
        for index, wrong in ((1, (403, {})), (2, (200, good)), (3, (200, good)),
                             (4, (200, good)), (5, (200, good)), (6, (200, good))):
            changed = list(responses)
            changed[index] = wrong
            with self.subTest(index=index), patch.object(gateway, "request", side_effect=changed):
                with self.assertRaises(ValueError):
                    gateway.probe_admin()

    def test_live_mfa_is_verified_in_both_real_api_services(self):
        with patch.object(gateway, "run", side_effect=["a" * 12 + "\n", "", "b" * 12 + "\n", ""]) as run:
            gateway.verify_mfa_policy()
            self.assertEqual(run.call_count, 4)
            self.assertIn("app.core.session_cookies", run.call_args_list[1].args[-1])
            self.assertIn("app.core.auth", run.call_args_list[3].args[-1])
            self.assertIn("settings.production and admin_mfa_required()", run.call_args_list[3].args[-1])
        for output in ("", "a" * 12 + "\n" + "b" * 12 + "\n", "unexpected"):
            with patch.object(gateway, "run", return_value=output), self.assertRaises(ValueError):
                gateway.verify_mfa_policy()

    def test_failed_probe_restores_original_config(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            conf = directory / "api.inc"
            previous = previous_config()
            conf.write_text(previous)
            # Exercise the actual replacement while avoiding root operations.
            def replace(path, data, info):
                path.write_bytes(data)
            with patch.object(gateway, "CONFIG", conf), patch.object(gateway, "STATE", directory), \
                 patch.object(gateway.os, "geteuid", return_value=0), \
                 patch.object(gateway, "trusted", return_value=conf.stat()), \
                 patch.object(gateway, "verify_mount"), patch.object(gateway, "verify_mfa_policy"), \
                 patch.object(gateway, "nginx") as nginx, \
                 patch.object(gateway, "replace", side_effect=replace), \
                 patch.object(gateway, "wait_for_probe", side_effect=ValueError("test failure")):
                with self.assertRaises(ValueError):
                    gateway.main()
            self.assertEqual(conf.read_text(), previous)
            self.assertEqual(nginx.call_count, 5)
            backups = list(directory.glob("cftradex-gateway-backup-*"))
            self.assertEqual(len(backups), 1)
            self.assertEqual(backups[0].read_text(), previous)

    def test_mfa_policy_failure_prevents_opening_gateway(self):
        with tempfile.TemporaryDirectory() as tmp:
            conf = Path(tmp) / "api.inc"
            previous = previous_config()
            conf.write_text(previous)
            with patch.object(gateway, "CONFIG", conf), patch.object(gateway, "STATE", Path(tmp)), \
                 patch.object(gateway.os, "geteuid", return_value=0), \
                 patch.object(gateway, "trusted", return_value=conf.stat()), \
                 patch.object(gateway, "verify_mount"), patch.object(gateway, "replace") as replace, \
                 patch.object(gateway, "verify_mfa_policy", side_effect=ValueError("MFA required")):
                with self.assertRaises(ValueError):
                    gateway.main()
                replace.assert_not_called()
            self.assertEqual(conf.read_text(), previous)


if __name__ == "__main__":
    unittest.main()
