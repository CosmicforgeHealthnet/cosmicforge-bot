"""Test the privileged bundle protocol without using the real host or Docker."""
import base64
import hashlib
import importlib.util
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

SOURCE = Path(__file__).resolve().parents[4] / "deploy/vps/bundle-supervisor.py"
SPEC = importlib.util.spec_from_file_location("bundle_supervisor", SOURCE)
bundle = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(bundle)
SHA = "a" * 40


class HostBundleTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.files = {name: name.encode() for name in bundle.FILES}
        self.payload = bundle.manifest(self.files)
        self.digest = hashlib.sha256(self.payload).hexdigest()
        self.private = self.root / "private"
        self.public = self.root / "public"
        subprocess.run(["openssl", "genpkey", "-algorithm", "ED25519", "-out", str(self.private)],
                       check=True, capture_output=True)
        subprocess.run(["openssl", "pkey", "-in", str(self.private), "-pubout", "-out", str(self.public)],
                       check=True, capture_output=True)
        data = self.root / "manifest"
        data.write_bytes(self.payload)
        self.signature = base64.b64encode(subprocess.run(
            ["openssl", "pkeyutl", "-sign", "-rawin", "-inkey", str(self.private), "-in", str(data)],
            check=True, capture_output=True).stdout)

    def test_digest_independent_of_application_revision(self):
        self.assertEqual(self.payload, bundle.manifest(dict(reversed(list(self.files.items())))))
        self.assertNotEqual(self.payload, bundle.manifest(dict(self.files, **{"vps/release.sh": b"changed"})))
        with self.assertRaises(ValueError):
            bundle.manifest({})

    def test_real_signature_verification_and_tampering(self):
        bundle.verify_signature(self.payload, self.signature, self.public)
        for payload, signature in [(self.payload + b"x", self.signature),
                                   (self.payload, base64.b64encode(b"x" * 64)),
                                   (self.payload, b"not_base64")]:
            with self.assertRaises(ValueError):
                bundle.verify_signature(payload, signature, self.public)

    def test_git_approval_transport_rejects_lightweight_or_bad_tag(self):
        tag = bundle.TAG_PREFIX + self.digest
        annotation = b"object " + SHA.encode() + b"\ntype commit\ntag " + tag.encode() + b"\n\n" + self.signature + b"\n"
        with patch.object(bundle, "git", side_effect=[b"", b"tag\n", annotation]):
            self.assertEqual(bundle.git_signature(self.digest), self.signature)
        for replies in ([b"", b"commit\n"], [b"", b"tag\n", b"malformed"]):
            with patch.object(bundle, "git", side_effect=replies), self.assertRaises(ValueError):
                bundle.git_signature(self.digest)

    def test_immutable_install_and_atomic_pointer(self):
        store = self.root / "bundles"
        store.mkdir()
        target = bundle.install_bundle(store, self.digest, self.files)
        with patch.object(bundle, "root_owned"):
            self.assertEqual(bundle.install_bundle(store, self.digest, self.files), target)
            (target / "vps/release.sh").write_bytes(b"tampered")
            with self.assertRaises(ValueError):
                bundle.install_bundle(store, self.digest, self.files)
        bundle.activate(self.root, self.digest)
        self.assertEqual((self.root / "active").resolve(), target)
        bundle.activate(self.root, "b" * 64)
        self.assertEqual(os.readlink(self.root / "active"), "bundles/" + "b" * 64)

    def simulate(self, *, status=0, changed=False, stale=False, ci_failure=False, bad_signature=False,
                 existing_lock=False):
        root, state, config = (self.root / name for name in ("root", "state", "etc"))
        for path in (root, state, config):
            path.mkdir()
        for name in bundle.STABLE + ("vps/verify-ci.py",):
            path = root / name
            path.parent.mkdir(exist_ok=True)
            path.write_bytes(self.files[name])
        if changed:
            (root / "vps/queue-release.sh").write_bytes(b"wrong")
        (root / "active").symlink_to("bundles/" + "b" * 64)
        if existing_lock:
            (state / "lock").mkdir()
        called = []

        def fake_run(args, **kwargs):
            if "-I" in args:
                called.append("ci")
                if ci_failure:
                    raise subprocess.CalledProcessError(1, args)
                return subprocess.CompletedProcess(args, 0)
            if args[0] == "/bin/bash":
                called.append("release")
                self.assertEqual(kwargs["env"]["DEPLOY_LOCK_HELD"], str(state / "lock"))
                self.assertEqual(os.readlink(root / "active"), "bundles/" + "b" * 64)
                return subprocess.CompletedProcess(args, status)
            return real_run(args, **kwargs)

        def fake_git(*args):
            if args[0] == "ls-remote":
                return ((("c" * 40) if stale else SHA) + "\trefs/heads/main\n").encode()
            return b""

        def fake_blob(revision, name):
            self.assertEqual(revision, SHA)
            return self.files[name]

        real_run = subprocess.run
        original_umask = os.umask(0o077)
        try:
            with patch.multiple(bundle, ROOT=root, STATE=state, CONFIG=config, PUBLIC_KEY=self.public), \
                 patch.object(bundle.os, "geteuid", return_value=0), patch.object(bundle, "root_owned"), \
                 patch.object(bundle, "git", side_effect=fake_git), patch.object(bundle, "git_blob", side_effect=fake_blob), \
                 patch.object(bundle, "diagnostic"), patch.object(bundle, "git_signature", return_value=b"invalid" if bad_signature else self.signature), \
                 patch.object(bundle.subprocess, "run", side_effect=fake_run):
                if existing_lock or changed or stale:
                    with self.assertRaises(bundle.Refused):
                        bundle.deploy(SHA, "100", "1")
                elif bad_signature:
                    with self.assertRaises(ValueError):
                        bundle.deploy(SHA, "100", "1")
                elif ci_failure:
                    with self.assertRaises(subprocess.CalledProcessError):
                        bundle.deploy(SHA, "100", "1")
                else:
                    self.assertEqual(bundle.deploy(SHA, "100", "1"), status)
        finally:
            os.umask(original_umask)
        self.assertEqual((state / "lock").exists(), existing_lock)
        expected = self.digest if not (status or changed or stale or ci_failure or bad_signature or existing_lock) else "b" * 64
        self.assertEqual(os.readlink(root / "active"), "bundles/" + expected)
        self.assertEqual("release" in called, not (changed or stale or ci_failure or bad_signature or existing_lock))

    def test_successful_release_promotes(self): self.simulate()
    def test_failed_release_retains_previous_pointer(self): self.simulate(status=2)
    def test_stable_trust_boundary_change_refused(self): self.simulate(changed=True)
    def test_stale_main_refused(self): self.simulate(stale=True)
    def test_failed_ci_refused(self): self.simulate(ci_failure=True)
    def test_unsigned_bundle_refused(self): self.simulate(bad_signature=True)
    def test_existing_deploy_lock_preserved(self): self.simulate(existing_lock=True)


if __name__ == "__main__":
    unittest.main()
