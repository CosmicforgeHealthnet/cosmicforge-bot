#!/usr/bin/env python3
"""Root-installed, independently authorized CF TradeX host bundle lifecycle.

The restricted SSH key can request a release, not authorize privileged code.
A detached Ed25519 signature covers the exact bytes of the versioned bundle.
The stable SSH/CI trust boundary cannot update itself.
"""
import base64
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile

ROOT = Path("/usr/local/lib/cosmicforge-trading")
STATE = Path("/var/lib/cosmicforge-trading/deploy-state")
CONFIG = Path("/etc/cosmicforge-trading")
PUBLIC_KEY = CONFIG / "host-bundle-signing.pub"
REPO = "/opt/cosmicforge-trading/repo"
REMOTE = "git@github.com:CosmicforgeHealthnet/cosmicforge-bot.git"
ENV = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LC_ALL": "C"}
DYNAMIC = (
    "containers/backend.Dockerfile", "containers/live-release.Dockerfile",
    "staging/deploy.sh", "staging/rollback.sh", "staging/restore.sh", "staging/lib.sh",
    "staging/release_gate.py", "staging/docker-compose.staging.yml",
    "vps/compose.yml", "vps/host-env.sh", "vps/release.sh", "vps/verify-ci.py",
    "vps/production-diagnostics.py",
)
# These files define the privilege boundary. Upgrading them requires an explicit
# administrator operation, not a signature created by a repository workflow.
STABLE = ("vps/bundle-supervisor.py", "vps/queue-release.sh", "vps/request-release.sh",
          "vps/sshd.conf", "vps/sudoers")
FILES = tuple(sorted(DYNAMIC + STABLE))
TAG_PREFIX = "cftradex-host-bundle-"
MAX_FILE = 2 * 1024 * 1024


class Refused(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def manifest(files):
    if set(files) != set(FILES):
        raise ValueError("unexpected host bundle file set")
    return (json.dumps({"schema": "cftradex.host-bundle/1",
                        "repository": "CosmicforgeHealthnet/cosmicforge-bot",
                        "files": {name: hashlib.sha256(files[name]).hexdigest()
                                  for name in FILES}},
                       sort_keys=True, separators=(",", ":")) + "\n").encode()


def blob_from_checkout(path):
    if not path.is_file() or path.is_symlink() or path.stat().st_size > MAX_FILE:
        raise ValueError("invalid checkout bundle file")
    return path.read_bytes()


def root_owned(path, directory=False):
    mode = path.lstat()
    kind = stat.S_ISDIR if directory else stat.S_ISREG
    if not kind(mode.st_mode) or mode.st_uid != 0 or mode.st_mode & 0o022:
        raise ValueError(f"untrusted root-controlled path: {path}")


def git(*args):
    return subprocess.run(
        ["/usr/sbin/runuser", "-u", "cftrading", "--", "/usr/bin/git", "-C", REPO,
         "-c", "core.hooksPath=/dev/null", *args],
        stdin=subprocess.DEVNULL, capture_output=True, check=True, timeout=120, env=ENV,
    ).stdout


def git_blob(revision, name):
    path = "deploy/" + name
    # Refuse symlinks, gitlinks, missing paths and oversized content. Use a
    # blob lookup, not extraction of a repository-controlled tar archive.
    entry = git("ls-tree", revision, "--", path).decode("ascii").strip()
    if not re.fullmatch(r"100(?:644|755) blob [0-9a-f]{40}\t" + re.escape(path), entry):
        raise ValueError(f"not a regular Git blob: {path}")
    oid = entry.split()[2]
    size = int(git("cat-file", "-s", oid))
    if not 0 < size <= MAX_FILE:
        raise ValueError(f"invalid bundle blob size: {path}")
    content = git("cat-file", "blob", oid)
    if len(content) != size:
        raise ValueError("bundle blob size changed")
    return content


def verify_signature(payload, signature, key):
    # Signature is one raw Ed25519 signature, base64 encoded in an annotated
    # Git tag created by the protected GitHub environment.
    raw = base64.b64decode(signature.strip(), validate=True)
    if len(raw) != 64:
        raise ValueError("invalid Ed25519 signature size")
    with tempfile.TemporaryDirectory(prefix="cf-bundle-verify-") as tmp:
        data, sig = Path(tmp) / "manifest", Path(tmp) / "signature"
        data.write_bytes(payload)
        sig.write_bytes(raw)
        result = subprocess.run(
            ["/usr/bin/openssl", "pkeyutl", "-verify", "-rawin", "-pubin",
             "-inkey", str(key), "-in", str(data), "-sigfile", str(sig)],
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            timeout=15, env=ENV,
        )
        if result.returncode:
            raise ValueError("host bundle signature did not verify")


def git_signature(digest):
    # The Git tag is a transport for the signature, not a trust decision.
    # An unauthorized tag creator cannot create a valid Ed25519 signature.
    tag = TAG_PREFIX + digest
    local = "refs/cftradex/approvals/" + digest
    git("fetch", "--no-tags", "--no-recurse-submodules", REMOTE,
        "refs/tags/" + tag + ":" + local)
    if git("cat-file", "-t", local).strip() != b"tag":
        raise ValueError("host approval must be an annotated Git tag")
    annotation = git("cat-file", "-p", local)
    if len(annotation) > 4096:
        raise ValueError("host approval tag exceeds size limit")
    headers, separator, message = annotation.partition(b"\n\n")
    if not separator or b"tag " + tag.encode() not in headers.splitlines():
        raise ValueError("invalid host approval tag")
    return message.strip()


def install_bundle(store, digest, files):
    # The directory name is content-addressed. Never edit a deployed bundle.
    target = store / digest
    if target.exists() or target.is_symlink():
        root_owned(target, directory=True)
        for name, content in files.items():
            path = target / name
            root_owned(path.parent, directory=True)
            root_owned(path)
            if path.read_bytes() != content:
                raise ValueError("existing immutable bundle differs")
        return target
    with tempfile.TemporaryDirectory(prefix=".staging-", dir=store) as tmp:
        stage = Path(tmp) / "bundle"
        stage.mkdir(mode=0o700)
        for name, content in files.items():
            path = stage / name
            path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            path.write_bytes(content)
            path.chmod(0o700 if path.suffix in {".sh", ".py"} else 0o600)
        # Exact bytes have been verified and staged privately. Publish as one
        # directory rename. Old bundles remain available for operator recovery.
        stage.rename(target)
    return target


def activate(root, digest):
    active = root / "active"
    if active.exists() and not active.is_symlink():
        raise ValueError("active bundle pointer is not a symlink")
    with tempfile.TemporaryDirectory(prefix=".active-", dir=root) as tmp:
        link = Path(tmp) / "link"
        link.symlink_to("bundles/" + digest)
        os.replace(link, active)


def diagnostic(code):
    report = os.environ.get("CFTRADEX_RELEASE_DIAGNOSTIC_FILE")
    if report:
        # The stable queue creates this private file. Never return arbitrary
        # exception text, paths, or root journal output to the restricted SSH user.
        path = Path(report)
        try:
            root_owned(path)
            path.write_text(code + "\n")
        except (OSError, ValueError):
            # The SSH waiter may disconnect and remove its report while the
            # independent systemd unit is still running.
            pass


def deploy(revision, run_id, attempt):
    if os.geteuid() != 0:
        raise ValueError("root supervisor required")
    if not (re.fullmatch(r"[a-f0-9]{40}", revision)
            and re.fullmatch(r"[1-9][0-9]{0,18}", run_id)
            and re.fullmatch(r"[1-9][0-9]{0,8}", attempt)):
        raise ValueError("invalid release identifiers")
    os.umask(0o077)
    for path in (ROOT, ROOT / "vps", STATE, CONFIG):
        root_owned(path, directory=True)
    # Share the existing deploy/rollback/restore lock. The trusted child will
    # inherit it, and cannot accidentally delete it on a normal exit.
    diagnostic("DEPLOYMENT_LOCK")
    lock = STATE / "lock"
    try:
        lock.mkdir(mode=0o700)
    except FileExistsError as exc:
        raise Refused("DEPLOYMENT_LOCK", "another operation holds the deploy lock") from exc
    try:
        (lock / "owner").write_text(f"bundle supervisor pid={os.getpid()}\n")
        diagnostic("GIT_PREFLIGHT")
        git("fetch", "--no-tags", "--no-recurse-submodules", REMOTE, "refs/heads/main")
        if git("ls-remote", "--exit-code", REMOTE, "refs/heads/main").decode().strip() != revision + "\trefs/heads/main":
            raise Refused("MAIN_REVISION_MISMATCH", "release is not current main")
        diagnostic("CI_EVIDENCE")
        verifier = ROOT / "vps/verify-ci.py"
        root_owned(verifier)
        subprocess.run(["/usr/bin/python3", "-I", str(verifier), revision, run_id, attempt],
                       stdin=subprocess.DEVNULL, check=True, timeout=90, env=ENV)
        diagnostic("HOST_BUNDLE_APPROVAL")
        files = {name: git_blob(revision, name) for name in FILES}
        for name in STABLE:
            path = ROOT / name
            root_owned(path)
            if path.read_bytes() != files[name]:
                raise Refused("HOST_SUPERVISOR_UPGRADE_REQUIRED", "stable trust boundary changed: " + name)
        payload = manifest(files)
        digest = hashlib.sha256(payload).hexdigest()
        root_owned(PUBLIC_KEY)
        signature = git_signature(digest)
        verify_signature(payload, signature, PUBLIC_KEY)

        diagnostic("HOST_BUNDLE_INSTALL")
        store = ROOT / "bundles"
        store.mkdir(mode=0o700, exist_ok=True)
        root_owned(store, directory=True)
        bundle = install_bundle(store, digest, files)
        active = ROOT / "active"
        # Preflight the pointer before any application changes.
        if (active.exists() or active.is_symlink()) and not active.is_symlink():
            raise ValueError("active bundle pointer is not a symlink")
        child_env = dict(ENV, DEPLOY_LOCK_HELD=str(lock))
        if os.environ.get("CFTRADEX_RELEASE_DIAGNOSTIC_FILE"):
            child_env["CFTRADEX_RELEASE_DIAGNOSTIC_FILE"] = os.environ["CFTRADEX_RELEASE_DIAGNOSTIC_FILE"]
        result = subprocess.run(["/bin/bash", str(bundle / "vps/release.sh"), revision, run_id, attempt],
                                stdin=subprocess.DEVNULL, env=child_env)
        if result.returncode:
            return result.returncode if result.returncode > 0 else 128 - result.returncode
        # Only promote the pointer after the existing release health gates
        # succeeded. Failed releases leave the old operator recovery path intact.
        diagnostic("HOST_BUNDLE_PROMOTION")
        activate(ROOT, digest)
        print(f"Accepted host bundle {digest} for revision {revision}")
        return 0
    finally:
        (lock / "owner").unlink(missing_ok=True)
        lock.rmdir()


def diagnostics():
    """Run only the collector installed by the accepted signed bundle."""
    if os.geteuid() != 0:
        return 2
    try:
        for path in (ROOT, ROOT / "vps", ROOT / "bundles"):
            root_owned(path, directory=True)
        guard = os.open(ROOT / "vps", os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            fcntl.flock(guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
            pointer = ROOT / "active"
            info = pointer.lstat()
            target = Path(os.readlink(pointer))
            if info.st_uid != 0 or not re.fullmatch(r"bundles/[0-9a-f]{64}", target.as_posix()):
                return 2
            bundle = ROOT / target
            root_owned(bundle, directory=True)
            root_owned(bundle / "vps", directory=True)
            collector = bundle / "vps/production-diagnostics.py"
            root_owned(collector)
            return subprocess.run(["/usr/bin/python3", "-I", str(collector)],
                                  stdin=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                  timeout=100, env=ENV).returncode
        finally:
            os.close(guard)
    except (OSError, ValueError, subprocess.SubprocessError):
        return 2


def main():
    args = sys.argv[1:]
    if args == ["diagnostics"]:
        return diagnostics()
    if len(args) == 2 and args[0] == "manifest":
        deploy_dir = Path(args[1]) / "deploy"
        sys.stdout.buffer.write(manifest({name: blob_from_checkout(deploy_dir / name) for name in FILES}))
        return 0
    if len(args) != 3:
        raise ValueError("expected manifest CHECKOUT or revision run_id attempt")
    return deploy(*args)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Refused as exc:
        diagnostic(exc.code)
        sys.exit(str(exc))
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        sys.exit(f"Host bundle operation refused: {exc}")
