#!/usr/bin/env python3
"""Reconcile CF TradeX's reviewed website and admin gateway policies.

The caller authenticates these exact bytes from the signed host release.
No paths, commands or configuration are supplied by the SSH caller.
"""
import json
import ipaddress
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
ADMIN_ORIGIN = "https://admin.cftradex.com"
ADMIN_HOST = "admin-api.cftradex.com"
ADMIN_ORIGINS = '''map $http_origin $cosmicforge_admin_origin_denied {
    default 1;
    "" 0;
    "https://admin.cftradex.com" 0;
    "https://admin-api.cftradex.com" 0;
}'''
ADMIN_GUARD = "if ($cosmicforge_admin_origin_denied) { return 403; }"
ADMIN_ACCESS = "# Location-independent admin access: production MFA, session checks and rate limits remain mandatory."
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


def rewrite_admin_access(original):
    """Replace only the reviewed inline IPv4 ACL in the dedicated admin TLS vhost.

    Unknown/duplicate ACLs, origin maps or vhosts fail closed. The separate
    origin guard, TLS configuration, auth rate limit and upstreams are not edited.
    """
    maps = re.findall(r'^map [^\n]* \$cosmicforge_admin_origin_denied \{\n.*?^\}',
                      original, re.M | re.S)
    normalize = lambda value: [line.strip() for line in value.splitlines() if line.strip()]
    if len(maps) != 1 or normalize(maps[0]) != normalize(ADMIN_ORIGINS):
        raise ValueError("unrecognized CF TradeX admin origin map")
    hosts = list(re.finditer(r'^[ \t]*server_name[ \t]+admin-api\.cftradex\.com;[ \t]*$', original, re.M))
    guards = list(re.finditer(r'^[ \t]*' + re.escape(ADMIN_GUARD) + r'[ \t]*$', original, re.M))
    if len(hosts) != 1 or len(guards) != 1 or hosts[0].end() >= guards[0].start():
        raise ValueError("expected one dedicated CF TradeX admin origin guard")
    before_guard = original[hosts[0].end():guards[0].start()]
    if (re.search(r'^[ \t]*(?:server_name\b|server\s*\{|location\b|\})', before_guard, re.M)
            or '/etc/letsencrypt/live/cftradex-api/fullchain.pem;' not in before_guard):
        raise ValueError("admin origin guard is outside the reviewed TLS vhost")
    suffix = original[guards[0].end():]
    match = re.match(r'\n(?P<acl>.*?)\n[ \t]*location /admin-api/api/admin/ \{', suffix, re.S)
    if not match:
        raise ValueError("unrecognized admin route immediately after origin guard")
    # Refuse to open an altered admin vhost or one with a missing auth limiter.
    # The archived shared gateway uses private Unix-socket upstreams, not public ports.
    route_end = re.search(r'^[ \t]*location / \{ return 404; \}[ \t]*$', suffix, re.M)
    if route_end is None or re.search(r'^[ \t]*server_name\b', suffix[:route_end.end()], re.M):
        raise ValueError("unrecognized admin vhost route boundary")
    routes = "\n".join(normalize(suffix[match.end('acl'):route_end.end()]))
    for required in (
            "location /admin-api/api/admin/ {\nproxy_pass http://cftradex_18100/api/admin/;\n}",
            "location ^~ /api/v1/admin-auth/ {\nlimit_req zone=cosmicforge_vps_auth burst=10 nodelay;\n"
            "proxy_pass http://cftradex_18000;\n}",
            "location ^~ /api/v1/auth/ { return 404; }"):
        if routes.count(required) != 1:
            raise ValueError("admin route, private relay or auth rate limit differs from reviewed policy")
    if (original.count("limit_req_zone $binary_remote_addr zone=cosmicforge_vps_auth:10m rate=30r/m;") != 1
            or "limit_req_status 429;" not in before_guard
            or "ssl_protocols TLSv1.2 TLSv1.3;" not in before_guard):
        raise ValueError("missing reviewed admin rate-limit or TLS policy")
    acl = match.group('acl').strip()
    if acl == ADMIN_ACCESS:
        return original
    old = re.fullmatch(r'(?:allow[ \t]+([0-9.]+(?:/[0-9]{1,2})?);[ \t]*\n[ \t]*)?deny all;', acl)
    if not old:
        raise ValueError("unrecognized CF TradeX admin ACL; refusing to overwrite")
    if old[1]:
        network = ipaddress.ip_network(old[1], strict=False)
        if network.version != 4 or network.prefixlen == 0 or not network.is_global:
            raise ValueError("unexpected CF TradeX legacy office/VPN range")
    start = guards[0].end() + match.start('acl')
    end = guards[0].end() + match.end('acl')
    return original[:start] + ADMIN_ACCESS + "\n" + original[end:]


def reconcile(original):
    return rewrite_admin_access(rewrite(original))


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


def verify_mfa_policy():
    # Do not open the gateway if either running API is absent, replicated in
    # an unexpected way, or able to issue/accept password-only admin sessions.
    # The probes print no settings, credentials or account data.
    for service, module in (("user-backend", "app.core.session_cookies"),
                            ("admin-backend", "app.core.auth")):
        containers = run(DOCKER, "ps", "--filter", "label=com.docker.compose.project=cosmicforge-trading",
                         "--filter", "label=com.docker.compose.service=" + service,
                         "--format", "{{.ID}}").splitlines()
        if len(containers) != 1 or not re.fullmatch(r"[a-f0-9]{12,64}", containers[0]):
            raise ValueError(f"expected exactly one running {service} for the admin MFA check")
        run(DOCKER, "exec", containers[0], "python", "-c",
            "from app.core.config import settings; from " + module + " import admin_mfa_required; "
            "assert settings.production and admin_mfa_required(), 'production admin MFA not enforced'")


def request(path, method, origin, *, host="api.cftradex.com", preflight_method="POST",
            preflight_headers="content-type"):
    args = ["/usr/bin/curl", "--noproxy", "*", "--resolve", host + ":443:127.0.0.1",
            "--max-time", "8", "-sS", "-o", "/dev/null", "-D", "-", "-w", "\n%{http_code}",
            "-X", method, "-H", "Origin: " + origin]
    if method == "OPTIONS":
        args += ["-H", "Access-Control-Request-Method: " + preflight_method,
                 "-H", "Access-Control-Request-Headers: " + preflight_headers]
    if method == "POST":
        # Deliberately omit credentials: request validation must reject this,
        # without attempting an account login or creating an authenticated session.
        args += ["-H", "Content-Type: application/x-www-form-urlencoded", "--data", ""]
    raw = run(*args, "https://" + host + path)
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


def probe_admin():
    realm = "/api/v1/admin-auth"
    for path, method, expected in (
            (realm + "/csrf", "GET", (200,)),
            (realm + "/login", "OPTIONS", (200, 204)),
            (realm + "/login", "POST", (422,)),
            (realm + "/me", "GET", (401,)),
            ("/admin-api/api/admin/dashboard/stats", "GET", (401,))):
        code, h = request(path, method, ADMIN_ORIGIN, host=ADMIN_HOST,
                          preflight_headers="content-type,x-csrf-token")
        if (code not in expected or h.get("access-control-allow-origin") != [ADMIN_ORIGIN]
                or h.get("access-control-allow-credentials") != ["true"] or "set-cookie" in h):
            raise ValueError(f"admin gateway contract rejected {method} {path}: HTTP {code}")
        if method == "OPTIONS":
            methods = {v.strip() for line in h.get("access-control-allow-methods", []) for v in line.split(",")}
            allowed = {v.strip().lower() for line in h.get("access-control-allow-headers", []) for v in line.split(",")}
            if "POST" not in methods or not {"content-type", "x-csrf-token"} <= allowed or "*" in allowed:
                raise ValueError("admin login preflight contract failed")
    for path, source, expected in ((realm + "/csrf", "https://app.cftradex.com", 403),
                                   (realm + "/csrf", "https://untrusted.invalid", 403),
                                   ("/api/v1/auth/csrf", ADMIN_ORIGIN, 404)):
        code, h = request(path, "GET", source, host=ADMIN_HOST)
        if code != expected or "access-control-allow-origin" in h:
            raise ValueError(f"admin gateway realm/origin isolation failed: HTTP {code}")


def wait_for_probe():
    for attempt in range(5):
        try:
            probe()
            probe_admin()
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
    verify_mfa_policy()
    original = CONFIG.read_bytes()
    proposed = reconcile(original.decode("utf-8")).encode("utf-8")
    nginx("-t")
    if original == proposed:
        wait_for_probe()
        print("CF TradeX website and admin gateways already reconciled")
        return

    fd, backup = tempfile.mkstemp(prefix="cftradex-gateway-backup-", dir=STATE)
    with os.fdopen(fd, "wb") as file:
        file.write(original)
        file.flush()
        os.fsync(file.fileno())
    if CONFIG.read_bytes() != original:
        raise ValueError("gateway changed during reconciliation; refusing to overwrite")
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
    print("CF TradeX website and admin gateways reconciled; verified login preflight, anonymous refusal and origin isolation")


if __name__ == "__main__":
    main()
