#!/usr/bin/env python3
"""Reconcile only CF TradeX's public website origin map in the shared gateway.

The caller authenticates these exact bytes from the signed host release.
No paths, commands or configuration are supplied by the SSH caller.
"""
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import tempfile
import time

GATEWAY = "cosmic_gateway_dev"
CERT_ROOT = Path("/etc/letsencrypt")
CONFIG = CERT_ROOT / "cftradex-gateway/api.inc"
STATE = Path("/var/lib/cosmicforge-trading/deploy-state")
DOCKER = "/usr/bin/docker"
ORIGIN = "https://cftradex.com"
OLD = """map $http_origin $cosmicforge_user_origin_denied {
    default 1;
    "" 0;
    "https://app.cftradex.com" 0;
    "https://api.cftradex.com" 0;
}"""
NEW = r"""map "$http_origin|$request_method|$uri" $cosmicforge_user_origin_denied {
    default 1;
    ~^\| 0;
    ~^https://(?:app|api)\.cftradex\.com\| 0;
    ~^https://cftradex\.com\|(?:GET|OPTIONS)\|/(?:public/(?:home|features|how-it-works|pricing)|api/public/status|api/legal/documents|api/v1/public/track-record)$ 0;
    "~^https://cftradex\.com\|(?:GET|OPTIONS)\|/api/legal/documents/[A-Za-z0-9_-]{1,128}$" 0;
    ~^https://cftradex\.com\|(?:POST|OPTIONS)\|/public/(?:session|track|pricing/intent)$ 0;
}"""
MAP = re.compile(r'^map [^\n]* \$cosmicforge_user_origin_denied \{\n.*?^\}', re.M | re.S)


def rewrite(original):
    """Recognize only the reviewed old/new origin map, not arbitrary vhosts."""
    matches = list(MAP.finditer(original))
    if len(matches) != 1:
        raise ValueError("expected exactly one CF TradeX user origin map")
    match = matches[0]
    normalize = lambda value: [line.strip() for line in value.splitlines() if line.strip()]
    if normalize(match.group()) == normalize(NEW):
        return original
    if normalize(match.group()) != normalize(OLD):
        raise ValueError("unrecognized CF TradeX user origin map; refusing to overwrite")
    return original[:match.start()] + NEW + original[match.end():]


def run(*args):
    return subprocess.run(args, check=True, capture_output=True, text=True, timeout=30).stdout


def trusted(path, directory=False):
    info = path.lstat()
    kind = stat.S_ISDIR if directory else stat.S_ISREG
    if not kind(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
        raise ValueError(f"untrusted gateway path: {path}")
    return info


def replace(path, data, info):
    # The certificate directory is bind-mounted, not the individual include,
    # so atomic replacement is visible to nginx in the running container.
    fd, name = tempfile.mkstemp(prefix=".cftradex-gateway-", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as file:
            file.write(data)
            os.fchown(file.fileno(), info.st_uid, info.st_gid)
            os.fchmod(file.fileno(), stat.S_IMODE(info.st_mode))
            file.flush()
            os.fsync(file.fileno())
        os.replace(name, path)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def verify_mount():
    doc = json.loads(run(DOCKER, "inspect", GATEWAY))[0]
    if not doc["State"]["Running"] or not any(
        item["Type"] == "bind" and item["Source"] == str(CERT_ROOT)
        and item["Destination"] == str(CERT_ROOT) for item in doc["Mounts"]
    ):
        raise ValueError("shared gateway does not have the expected certificate directory mount")


def nginx(*args):
    run(DOCKER, "exec", GATEWAY, "nginx", *args)


def request(path, method, origin):
    args = ["/usr/bin/curl", "--noproxy", "*", "--resolve", "api.cftradex.com:443:127.0.0.1",
            "--max-time", "8", "-sS", "-o", "/dev/null", "-D", "-", "-w", "\n%{http_code}",
            "-X", method, "-H", "Origin: " + origin]
    if method == "OPTIONS":
        args += ["-H", "Access-Control-Request-Method: POST",
                 "-H", "Access-Control-Request-Headers: content-type"]
    raw = run(*args, "https://api.cftradex.com" + path)
    headers, code = raw.rsplit("\n", 1)
    parsed = {}
    for line in headers.splitlines():
        if ":" in line:
            key, value = line.split(":", 1)
            parsed.setdefault(key.lower(), []).append(value.strip())
    return int(code), parsed


def probe():
    for path, method in (("/public/pricing", "GET"), ("/public/session", "OPTIONS")):
        code, h = request(path, method, ORIGIN)
        if (code not in (200, 204) or h.get("access-control-allow-origin") != [ORIGIN]
                or "access-control-allow-credentials" in h or "set-cookie" in h):
            raise ValueError(f"gateway public contract rejected {method} {path}: HTTP {code}")
        if method == "OPTIONS" and (h.get("access-control-allow-methods") != ["POST"]
                or not any("content-type" in v.lower() and "*" not in v
                           for v in h.get("access-control-allow-headers", []))):
            raise ValueError("gateway session preflight contract failed")
    for path, source in (("/api/v1/auth/csrf", ORIGIN), ("/public/pricing", "https://www.cftradex.com")):
        code, _ = request(path, "GET", source)
        if code != 403:
            raise ValueError(f"gateway origin isolation failed: HTTP {code}")


def wait_for_probe():
    for attempt in range(5):
        try:
            probe()
            return
        except (ValueError, subprocess.SubprocessError):
            if attempt == 4:
                raise
            time.sleep(2)


def main():
    if os.geteuid() != 0:
        raise ValueError("gateway reconciliation requires the signed root release")
    for path in (CERT_ROOT, CONFIG.parent, STATE):
        trusted(path, directory=True)
    info = trusted(CONFIG)
    verify_mount()
    original = CONFIG.read_bytes()
    proposed = rewrite(original.decode("utf-8")).encode("utf-8")
    nginx("-t")
    if original == proposed:
        wait_for_probe()
        print("CF TradeX website gateway already reconciled")
        return

    fd, backup = tempfile.mkstemp(prefix="cftradex-gateway-backup-", dir=STATE)
    with os.fdopen(fd, "wb") as file:
        file.write(original)
        file.flush()
        os.fsync(file.fileno())
    try:
        replace(CONFIG, proposed, info)
        nginx("-t")
        nginx("-s", "reload")
        wait_for_probe()
    except Exception:
        replace(CONFIG, original, info)
        nginx("-t")
        nginx("-s", "reload")
        raise
    print("CF TradeX website gateway reconciled; verified approved origin and private endpoint isolation")


if __name__ == "__main__":
    main()
