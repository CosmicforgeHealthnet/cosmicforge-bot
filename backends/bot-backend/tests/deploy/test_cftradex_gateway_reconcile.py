"""Shared VPS gateway changes must not widen portal access or alter other apps."""
import hashlib
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[4]
HELPER = ROOT / "deploy/vps/reconcile-gateway.py"
spec = importlib.util.spec_from_file_location("reconcile_gateway", HELPER)
gateway = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gateway)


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

    def test_failed_probe_restores_original_config(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            conf = directory / "api.inc"
            conf.write_text(gateway.OLD)
            # Exercise the actual replacement while avoiding root operations.
            def replace(path, data, info):
                path.write_bytes(data)
            with patch.object(gateway, "CONFIG", conf), patch.object(gateway, "STATE", directory), \
                 patch.object(gateway.os, "geteuid", return_value=0), \
                 patch.object(gateway, "trusted", return_value=conf.stat()), \
                 patch.object(gateway, "verify_mount"), patch.object(gateway, "nginx") as nginx, \
                 patch.object(gateway, "replace", side_effect=replace), \
                 patch.object(gateway, "wait_for_probe", side_effect=ValueError("test failure")):
                with self.assertRaises(ValueError):
                    gateway.main()
            self.assertEqual(conf.read_text(), gateway.OLD)
            self.assertEqual(nginx.call_count, 5)
            backups = list(directory.glob("cftradex-gateway-backup-*"))
            self.assertEqual(len(backups), 1)
            self.assertEqual(backups[0].read_text(), gateway.OLD)


if __name__ == "__main__":
    unittest.main()
