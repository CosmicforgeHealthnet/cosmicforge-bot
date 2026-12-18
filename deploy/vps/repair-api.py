#!/usr/bin/env python3
"""CF TradeX. Audit by default. --repair installs missing dedicated TLS sites only.
Based on deploy/vps/audit-host.py at 81c6402. Never starts or stops a bot.
Use sudo python3 -I repair-api.py --repair on the named Ubuntu host.
Existing custom vhosts are never overwritten. Only exposes verified backends.
"""
import argparse
import collections
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
from urllib.request import Request, urlopen

PROJECT = "cosmicforge-trading"
REPO = "CosmicforgeHealthnet/cosmicforge-bot"
ROOT = Path("/usr/local/lib") / PROJECT
STATE = Path("/var/lib") / PROJECT / "deploy-state"
CONFIG = Path("/etc") / PROJECT
BACKUPS = Path("/var/backups") / PROJECT
KEYS = Path("/etc/ssh/authorized_keys/cfdeploy")
REQUIRED_JOBS = {
    "Python lint (syntax and undefined names)",
    "Bot backend tests",
    "Legacy runtime on PostgreSQL",
    "User backend tests",
    "Admin backend, shared library and root unit tests",
    "User frontend (lint, test, build)",
    "Admin frontend (lint, test, build)",
    "Containers (build, migrate job, API smoke)",
}
BUNDLE = (
    "containers/backend.Dockerfile staging/deploy.sh staging/rollback.sh staging/restore.sh "
    "staging/lib.sh staging/release_gate.py staging/docker-compose.staging.yml vps/compose.yml "
    "vps/host-env.sh vps/verify-ci.py vps/release.sh vps/request-release.sh vps/queue-release.sh "
    "vps/sshd.conf vps/sudoers vps/nginx-common.inc vps/nginx-user.inc vps/nginx-admin.inc vps/nginx-zones.conf"
).split()
EXPECTED = {"postgres": 1, "bot-trading": 1, "bot-api": 2, "user-backend": 1,
            "admin-backend": 1, "ops-tick": 1, "healthcheck": 1}


def command(*args):
    return subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True, check=True,
                          timeout=30, text=True, env={"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LC_ALL": "C"}).stdout


def git(*args):
    return command("runuser", "-u", "cftrading", "--", "env",
                   "GIT_SSH_COMMAND=ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=10",
                   "git", "-C", "/opt/cosmicforge-trading/repo", *args)


def owned(path, private=False):
    st = path.lstat()
    return (stat.S_ISREG(st.st_mode) and st.st_uid == 0 and st.st_size > 0
            and not st.st_mode & (0o077 if private else 0o022))


def fingerprint(path):
    lines = command("ssh-keygen", "-lf", path).splitlines()
    if len(lines) != 1 or not re.fullmatch(r"SHA256:[A-Za-z0-9+/]{43}", lines[0].split()[1]):
        raise ValueError("Expected one public fingerprint")
    return lines[0].split()[1]


def restricted_sshd(output):
    rules = {
        "authenticationmethods publickey", "disableforwarding yes", "permittty no", "permituserrc no",
        "authorizedkeysfile /etc/ssh/authorized_keys/%u",
        f"forcecommand {ROOT}/vps/request-release.sh",
    }
    return rules.issubset(output.splitlines())


def restricted_sudo(output):
    # Fail closed on extra rules or unfamiliar sudo formatting.
    marker = "may run the following commands on"
    if marker not in output:
        return False
    grants = output.split(marker, 1)[1].splitlines()[1:]
    return [s.strip() for s in grants if s.strip()] == [f'(root) NOPASSWD: {ROOT}/vps/queue-release.sh ""']


def matching_file(revision, name, path):
    return (owned(path) and
            hashlib.sha256(path.read_bytes()).hexdigest() ==
            hashlib.sha256(git("show", f"{revision}:deploy/{name}").encode()).hexdigest())


def reader(revision, run_id):
    path = CONFIG / "secrets/github_actions_reader"
    if not owned(path, private=True):
        return False

    def get(suffix):
        url = f"https://api.github.com/repos/{REPO}/actions/runs/{run_id}{suffix}"
        req = Request(url)
        req.add_unredirected_header("Authorization", "Bearer " + path.read_text().strip())
        with urlopen(req, timeout=15) as result:
            if result.url != url:
                raise ValueError("Redirect")
            return json.load(result)

    run = get("")
    jobs = get("/jobs?filter=latest&per_page=100")["jobs"]
    passed = {j["name"] for j in jobs if j["run_id"] == run_id and j["head_sha"] == revision
              and j["conclusion"] == "success"}
    return (run["id"] == run_id and run["head_sha"] == revision and run["head_branch"] == "main"
            and run["path"] == ".github/workflows/ci.yml" and run["event"] == "push"
            and run["conclusion"] == "success" and run["repository"]["full_name"] == REPO
            and run["head_repository"]["full_name"] == REPO
            and REQUIRED_JOBS <= passed)


def containers():
    # Deliberately omit env, labels other than service, raw logs, and host paths.
    ids = command("docker", "ps", "-q", "--filter", f"label=com.docker.compose.project={PROJECT}").split()
    if not ids:
        return []
    template = ('{{index .Config.Labels "com.docker.compose.service"}} '
                '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}} '
                '{{json .NetworkSettings.Ports}}')
    rows = []
    for cid in ids:
        name, health, ports = command("docker", "inspect", "-f", template, cid).strip().split(" ", 2)
        if name not in EXPECTED:
            raise ValueError("Unexpected service")
        rows.append((cid, name, health, json.loads(ports) or {}))
    return rows


def bindings_ok(rows):
    for _, name, _, ports in rows:
        wanted = {"user-backend": "18000", "admin-backend": "18100"}.get(name)
        actual = [(port, item["HostIp"], item["HostPort"]) for port, items in ports.items() for item in items or []]
        if actual != ([("8000/tcp", "127.0.0.1", wanted)] if wanted else []):
            return False
    return True


def sealed(rows):
    # Filter inside Docker. Never return other environment values to the audit.
    names = ("BROKER_MUTATIONS_DISABLED=true", "DEMO_ORDER_SUBMISSION_ENABLED=false",
             "LIVE_ORDER_SUBMISSION_ENABLED=false")
    predicates = " ".join(f'(eq . "{value}")' for value in names)
    template = "{{range .Config.Env}}{{if or " + predicates + "}}{{println .}}{{end}}{{end}}"
    app = [row for row in rows if row[1] not in {"postgres", "healthcheck"}]
    return ({row[1] for row in app} == set(EXPECTED) - {"postgres", "healthcheck"}
            and all(sorted(command("docker", "inspect", "-f", template, row[0]).splitlines()) ==
                    sorted(names) for row in app))


def gateway_names():
    hosts = set()
    for line in command("nginx", "-T").splitlines():
        parts = line.split("#", 1)[0].split(";", 1)[0].split()
        if parts and parts[0] == "server_name":
            hosts.update(parts[1:])
    return {"api.cftradex.com", "admin-api.cftradex.com"} <= hosts


def mounts_ok(rows):
    for service, target, suffix in (("postgres", "/var/lib/postgresql/data", "pg-data"),
                                    ("bot-trading", "/var/lib/cosmicforge", "runtime-state"),
                                    ("bot-trading", "/var/lib/cosmicforge-anchor", "golive-anchor")):
        cid, = [cid for cid, name, _, _ in rows if name == service]
        volumes = command("docker", "inspect", "-f", "{{range .Mounts}}{{println .Destination .Name}}{{end}}", cid)
        if f"{target} {PROJECT}_{suffix}" not in volumes.splitlines():
            return False
    return True


def audit(revision, run_id):
    checks = {}

    def record(label, fn):
        try:
            checks[label] = "PASS" if fn() else "REVIEW"
        except (OSError, ValueError, KeyError, IndexError, TypeError, subprocess.SubprocessError):
            checks[label] = "UNAVAILABLE"

    def public_key(label, path):
        try:
            checks[label] = fingerprint(path)
        except (OSError, ValueError, IndexError, subprocess.SubprocessError):
            checks[label] = "UNAVAILABLE"

    public_key("host_ed25519_fingerprint", "/etc/ssh/ssh_host_ed25519_key.pub")
    public_key("cfdeploy_fingerprint", KEYS)
    record("cfdeploy_unprivileged", lambda: int(command("id", "-u", "cfdeploy")) > 0 and not
           {"docker", "root", "sudo", "disk", "lxd"}.intersection(command("id", "-nG", "cfdeploy").split()))
    record("root_owned_key", lambda: owned(KEYS) and KEYS.parent.lstat().st_uid == 0 and
           not KEYS.parent.is_symlink() and not KEYS.parent.stat().st_mode & 0o022)
    record("forced_command", lambda: restricted_sshd(command(
        "sshd", "-T", "-C", "user=cfdeploy,host=localhost,addr=127.0.0.1")))
    record("queue_only_sudo", lambda: restricted_sudo(command("sudo", "-n", "-l", "-U", "cfdeploy")))
    record("outbound_git", lambda: git("ls-remote", "--exit-code", f"git@github.com:{REPO}.git",
                                       "refs/heads/main").strip() == revision + "\trefs/heads/main")
    record("actions_reader", lambda: reader(revision, run_id))
    record("bundle_matches", lambda: all(matching_file(revision, name, ROOT / name) for name in BUNDLE))
    for file, path in (("sshd.conf", "/etc/ssh/sshd_config.d/90-cosmicforge-trading-ci.conf"),
                       ("sudoers", "/etc/sudoers.d/cosmicforge-trading-ci")):
        record(file, lambda: matching_file(revision, "vps/" + file, Path(path)))
    record("executable_launchers", lambda: all(os.access(ROOT / "vps" / name, os.X_OK)
                                              for name in ("request-release.sh", "queue-release.sh", "release.sh")))
    record("environment_present", lambda: all((CONFIG / name).stat().st_size > 0
                                              for name in ("trading.env", "secrets/postgres_password")))
    record("no_active_lock", lambda: STATE.is_dir() and not os.path.lexists(STATE / "lock"))
    record("backup_directory", BACKUPS.is_dir)
    record("free_space_floor", lambda: all(shutil.disk_usage(path).free >= 5 * 1024**3
                                           for path in (STATE, BACKUPS, "/var/lib/docker")))
    try:
        tag = (STATE / "current_tag").read_text().strip()
        checks["revision_in_state"] = tag if re.fullmatch("[a-f0-9]{40}", tag) else "REVIEW"
    except (OSError, ValueError):
        checks["revision_in_state"] = "UNAVAILABLE"
    record("gateway_names", gateway_names)
    try:
        rows = containers()
    except (OSError, ValueError, subprocess.SubprocessError):
        rows = []
    record("order_switches_in_containers", lambda: sealed(rows))
    record("private_bindings", lambda: bool(rows) and bindings_ok(rows))
    record("persistent_mounts", lambda: mounts_ok(rows))
    record("supervised_services", lambda: collections.Counter(row[1] for row in rows) == EXPECTED
           and all(row[2] == "healthy" for row in rows))
    if checks["persistent_mounts"] == "PASS":
        pg, = [row[0] for row in rows if row[1] == "postgres"]
        query = "BEGIN READ ONLY; SELECT max(version) FROM platform_schema_migrations; ROLLBACK;"
        record("schema_61", lambda: command("docker", "exec", pg, "psql", "-XAtwq", "-U", "cosmicforge",
                                            "-d", "cosmicforge", "-c", query).strip() == "61")
    else:
        checks["schema_61"] = "UNAVAILABLE"
    return checks



import fcntl
import socket
import ssl
import sys
import time
import tempfile
import ipaddress

REV = "81c6402198dcb82c67737fb20559abc8f35d836f"
RUN = 50299135503
IP = "77.216.185.254"
NAMES = ("api.cftradex.com", "admin-api.cftradex.com")
SITE = Path("/etc/nginx/conf.d/cftradex-api.conf")
CERT = Path("/etc/letsencrypt/live/cftradex-api")
ACL = Path("/etc/nginx/cosmicforge-trading/admin-allowlist.inc")
MARK = "# CFTradeX dedicated API v1"
def check(ok, why):
    if not ok:
        raise RuntimeError(why)


def nginx():
    dump = command("nginx", "-T")
    detected = set()
    source = ""
    for line in dump.splitlines():
        if line.startswith("# configuration file "):
            source = line[21:].rstrip(":")
        if re.search(r"\bserver_name\s+[^;]*(?:api\.cftradex\.com|\*\.cftradex\.com|\s\.cftradex\.com)(?:;|\s|$)", line.split("#")[0], re.I):
            detected.add(source)
    return dump, sorted(detected)


def tls_ok(name):
    try:
        with socket.create_connection(("127.0.0.1",443),timeout=4) as conn:
            with ssl.create_default_context().wrap_socket(conn, server_hostname=name) as peer:
                return ssl.cert_time_to_seconds(peer.getpeercert()["notAfter"]) > time.time()+86400
    except (OSError,ValueError):
        return False


def verify_release(report):
    checks = ["outbound_git", "persistent_mounts", "schema_61", "private_bindings",
              "supervised_services", "order_switches_in_containers","no_active_lock"]
    if report.get("revision_in_state") != REV or any(report.get(k)!="PASS" for k in checks):
        return False
    try:
        r = json.loads((STATE/"last_result.json").read_text())
        if not (r["status"]=="DEPLOYED" and r["serving_tag"]==r["to_tag"]==REV and
                json.loads(r["detail"].removeprefix("verdict "))["verdict"]=="READY"):
            return False
        for port in (18000,18100):
            command("curl","--noproxy","*","-fsS","--max-time","5",f"http://127.0.0.1:{port}/health")
        for host, route in (("app","auth"),("admin","admin-auth")):
            reply=command("curl","--noproxy","*","-fsS","--max-time","5","-H",
                          f"Origin: https://{host}.cftradex.com",f"http://127.0.0.1:18000/api/v1/{route}/csrf")
            if json.loads(reply)!={"csrf_token":None}:
                return False
        cid, = [cid for cid, name, _, _ in containers() if name=="healthcheck"]
        command("docker","exec",cid,"python","scripts/vps_health_check.py","--url","http://bot-trading:8000",
                "--acceptance","--expect-revision",REV,"--json")
        return True
    except (OSError,ValueError,TypeError,KeyError,AttributeError,subprocess.SubprocessError):
        return False


def admin_allowed():
    try:
        if not owned(ACL):
            return False
        lines = [line.split("#")[0].strip() for line in ACL.read_text().splitlines()]
        rules = [x for x in lines if x]
        if len(rules)<2 or rules[-1]!="deny all;":
            return False
        for line in rules[:-1]:
            m=re.fullmatch(r"allow\s+([^; ]+);",line)
            if not m or ipaddress.ip_network(m[1]).prefixlen==0:
                return False
        return True
    except (OSError,ValueError):
        return False


def ensure_cert():
    chain, key = CERT/"fullchain.pem", CERT/"privkey.pem"
    def valid():
        if not (chain.is_file() and key.is_file()):
            return False
        try:
            ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            ctx.load_cert_chain(chain,key,password=lambda: b"")
            command("openssl","x509","-noout","-in",str(chain),"-checkend","86400")
            names=command("openssl","x509","-noout","-in",str(chain),"-ext","subjectAltName")
            return set(re.findall(r"DNS:([^,\s]+)",names))==set(NAMES)
        except (OSError,subprocess.SubprocessError):
            return False
    if valid():
        return
    check(not os.path.lexists(CERT),"Existing certificate needs review. No replacement requested.")
    for cert in CERT.parent.glob("*/fullchain.pem"):
        sans=command("openssl","x509","-noout","-in",str(cert),"-ext","subjectAltName")
        if set(re.findall(r"DNS:([^,\s]+)",sans)).intersection((*NAMES,"*.cftradex.com")):
            raise RuntimeError("Existing certificate found at "+str(cert)+". Reuse it after review.")
    check(shutil.which("certbot"),"Certbot missing. Confirm the VPS certificate manager.")
    check(list(Path("/etc/letsencrypt/accounts/acme-v02.api.letsencrypt.org/directory").glob("*/regr.json")),
          "No existing production Certbot registration found.")
    print("Requesting a certificate for both API names using the existing Certbot account.",flush=True)
    subprocess.run(["certbot","certonly","--nginx","--non-interactive","--keep-until-expiring",
                    "--cert-name","cftradex-api","-d",NAMES[0],"-d",NAMES[1]],check=True,timeout=240)
    check(valid(),"Issued certificate did not pass the local checks.")


def render(user,admin,zones,common):
    data = MARK+"\n"+zones+"\nserver {\n    listen 80;\n    server_name "+" ".join(NAMES)+";\n    return 308 https://$host$request_uri;\n}\n"
    for host,route in zip(NAMES,(user,admin)):
        route=route.replace("include /etc/nginx/cosmicforge-trading/common.inc;",common)
        data+=f"""server {{
    listen 443 ssl;
    server_name {host};
    ssl_certificate {CERT}/fullchain.pem;
    ssl_certificate_key {CERT}/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
{route}
}}
"""
    return data


def write_site(data):
    with tempfile.NamedTemporaryFile(dir=SITE.parent,delete=False) as f:
        f.write(data)
        os.fchmod(f.fileno(),0o644)
    os.replace(f.name,SITE)


def activate(data,previous,ready,allowed):
    check(not os.path.lexists(STATE/"lock"), "A deployment is in progress.")
    check((SITE.read_bytes() if SITE.exists() else None)==previous,"Configuration changed during checks.")
    write_site(data.encode())
    try:
        nginx_test=subprocess.run(["nginx","-t"],capture_output=True,timeout=20)
        check(not nginx_test.returncode and b"conflicting server name" not in nginx_test.stderr,
              "Nginx rejected the proposed settings. Review nginx -t locally.")
        check(str(SITE) in nginx()[1],"New file is outside the active Nginx includes.")
        command("systemctl","reload","nginx")
        for _ in range(12):
            if all(tls_ok(h) for h in NAMES):
                break
            time.sleep(1)
        else:
            raise RuntimeError("Certificate validation failed after reload.")
        for host,role,route,expected in [(NAMES[0],"app","auth","200" if ready else "503"),
                                        (NAMES[1],"admin","admin-auth","403")]:
            def probe(path):
                return command("curl","--noproxy","*","-sS","--max-time","5","--resolve",f"{host}:443:127.0.0.1",
                               "-H",f"Origin: https://{role}.cftradex.com","-o","/dev/null","-w","%{http_code}",
                               f"https://{host}"+path).strip()
            code=probe(f"/api/v1/{route}/csrf")
            print(host,"TLS OK, HTTP",code)
            check(code==expected or (role=="admin" and allowed and code=="200"),"Unexpected API response.")
            if role=="app" and ready:
                check(probe("/api/v1/admin-auth/login")=="404","User host did not block admin route.")
    except BaseException:
        if previous is None:
            SITE.unlink()
        else:
            write_site(previous)
        command("nginx","-t")
        command("systemctl","reload","nginx")
        print("Previous site configuration restored.")
        raise

USER = "include /etc/nginx/cosmicforge-trading/common.inc;\n# Allow non-browser clients and same-origin requests. Reject other browser origins\n# before the shared authentication server can reflect a sibling portal's origin.\nif ($cosmicforge_user_origin_denied) { return 403; }\n\nlocation ~ ^/kyc/review(/|$) { return 404; }\nlocation ~ ^/api/(admin[^/]*|v1/admin[^/]*|v1/monitoring)(/|$) { return 404; }\n\nlocation ^~ /api/v1/events/ {\n    proxy_pass http://127.0.0.1:18000;\n    proxy_buffering off;\n    proxy_cache off;\n    proxy_read_timeout 1h;\n    access_log off;\n}\nlocation ~ ^/api/v1/auth/(login|register|verify-email|resend-verification|forgot-password|reset-password|2fa/verify)(/|$) {\n    limit_req zone=cosmicforge_vps_auth burst=10 nodelay;\n    proxy_pass http://127.0.0.1:18000;\n}\nlocation ^~ /kyc/documents/upload/ {\n    client_max_body_size 11m;\n    proxy_request_buffering off;\n    proxy_pass http://127.0.0.1:18000;\n}\nlocation ~ ^/(api|kyc|public)/ {\n    proxy_pass http://127.0.0.1:18000;\n}\nlocation / { return 404; }\n"
ADMIN = "include /etc/nginx/cosmicforge-trading/common.inc;\n# Allow non-browser clients and same-origin requests. Reject other browser origins\n# before the shared authentication server can reflect a sibling portal's origin.\nif ($cosmicforge_admin_origin_denied) { return 403; }\ninclude /etc/nginx/cosmicforge-trading/admin-allowlist.inc;\n\nlocation /admin-api/api/admin/ {\n    proxy_pass http://127.0.0.1:18100/api/admin/;\n}\nlocation ^~ /api/v1/admin-auth/ {\n    limit_req zone=cosmicforge_vps_auth burst=10 nodelay;\n    proxy_pass http://127.0.0.1:18000;\n}\nlocation ^~ /api/admin/emergency/ {\n    proxy_read_timeout 150s;\n    proxy_pass http://127.0.0.1:18000;\n}\nlocation ^~ /api/v1/auth/ { return 404; }\nlocation ~ ^/(api|public|monitoring|kyc)/ {\n    proxy_pass http://127.0.0.1:18000;\n}\nlocation / { return 404; }\n"
COMMON = "# Include inside each dedicated API TLS server block.\nserver_tokens off;\nclient_max_body_size 2m;\nlimit_req_status 429;\nlimit_req zone=cosmicforge_vps_api burst=40 nodelay;\nproxy_http_version 1.1;\nproxy_set_header Connection \"\";\nproxy_set_header Host $host;\nproxy_set_header Forwarded \"\";\nproxy_set_header X-Forwarded-Host $host;\nproxy_set_header X-Forwarded-Port 443;\nproxy_set_header X-Forwarded-Proto https;\nproxy_set_header X-Forwarded-For $remote_addr;\nproxy_set_header X-Real-IP $remote_addr;\nproxy_connect_timeout 5s;\nproxy_read_timeout 60s;\nadd_header Strict-Transport-Security \"max-age=31536000\" always;\nadd_header X-Content-Type-Options nosniff always;\n"
ZONES = "# Include once in nginx's http context.\nlimit_req_zone $binary_remote_addr zone=cosmicforge_vps_api:10m rate=20r/s;\nlimit_req_zone $binary_remote_addr zone=cosmicforge_vps_auth:10m rate=30r/m;\nmap $http_origin $cosmicforge_user_origin_denied {\n    default 1;\n    \"\" 0;\n    \"https://app.cftradex.com\" 0;\n    \"https://api.cftradex.com\" 0;\n}\nmap $http_origin $cosmicforge_admin_origin_denied {\n    default 1;\n    \"\" 0;\n    \"https://admin.cftradex.com\" 0;\n    \"https://admin-api.cftradex.com\" 0;\n}\n"
WAIT = "    location / { return 503; }"
BLOCK = "    location / { return 403; }"


def main(repair):
    check(os.geteuid()==0,"Run under sudo on the VPS.")
    os.umask(0o077)
    os.chdir("/")
    os.environ["PATH"]="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/snap/bin"
    check(IP in command("ip","-4","-o","addr","show").replace("/"," ").split(),"Wrong VPS or address behind NAT.")
    check(Path("/usr/local/lib/cosmicforge-trading/vps/request-release.sh").is_file() or (STATE.is_dir() and CONFIG.is_dir()),"Trading host identity not confirmed.")
    check(not os.path.lexists(STATE/"lock"),"Deployment in progress.")
    for name in NAMES:
        addresses={item[4][0] for item in socket.getaddrinfo(name,443,0,socket.SOCK_STREAM)}
        print(name, "A/AAAA", sorted(addresses), "TLS valid" if tls_ok(name) else "TLS review")
        check(addresses=={IP},"Resolve unexpected DNS before changing TLS.")
    dump,sites=nginx()
    print("API site files:",sites or "none","| Certbot:",shutil.which("certbot") or "absent",flush=True)
    print("Release lock:", "busy" if os.path.lexists(STATE/"lock") else "free")
    print("Venue review file present:", (STATE/"venue-review").is_file(), "(not evidence of current protection)")
    if repair and Path("/opt/cosmicforge-trading/repo").is_dir():
        try:
            git("-c","core.hooksPath=/dev/null","fetch","--no-tags","--no-recurse-submodules",
                "git@github.com:"+REPO+".git","refs/heads/main")
        except (OSError,subprocess.SubprocessError):
            print("Git fetch unavailable. Checking locally installed files.")
    report=audit(REV,RUN)
    accepted = STATE/"vps-accepted-tags"
    tag = report.get("revision_in_state","")
    report["current_release_accepted"] = bool(re.fullmatch("[0-9a-f]{40}",tag) and accepted.is_file() and tag in accepted.read_text().splitlines())
    print(json.dumps({k:v for k,v in report.items() if "fingerprint" not in k},indent=2),flush=True)
    ready=report["current_release_accepted"] and verify_release(report)
    allowed=ready and admin_allowed()
    if re.fullmatch("[0-9a-f]{40}",tag):
        try:
            cid, = [cid for cid, name, _, _ in containers() if name=="healthcheck"]
            info=subprocess.run(["docker","exec",cid,"python","scripts/vps_health_check.py","--url","http://bot-trading:8000","--acceptance","--expect-revision",tag,"--json"],timeout=30,capture_output=True)
            data=json.loads(info.stdout)
            print("Acceptance checks on current release:")
            for item in data["checks"]:
                name=item["check"]
                if not re.fullmatch("[a-z_]{1,48}",name) or item["level"] not in ("OK","WARN","FAIL"):
                    continue
                if name in ("live_order_gate","demo_order_gate","broker_mutations_disabled"):
                    value=str(item.get("detail")).lower()
                    print(name, value if value in ("true","false") else "unverified")
                elif item["level"]!="OK" or name in ("runtime_lease","completed_cycle","market_data","broker_sync"):
                    print(name, item["level"])
        except (OSError,ValueError,TypeError,KeyError,subprocess.SubprocessError):
            print("Current acceptance report not available on this image.")
    print("Backend accepted:",ready,"| Admin allowlist accepted:",allowed)
    if not repair:
        return
    if not ready and sites and not SITE.exists():
        raise RuntimeError("Custom sites detected. Existing configuration retained.")
    check(command("systemctl","is-active","nginx").strip()=="active","Host Nginx inactive.")
    check(re.search(r"(?m)^\s*include\s+/etc/nginx/conf\.d/\*\.conf\s*;",dump),"No standard Nginx conf.d include.")
    check(not SITE.is_symlink() and (not os.path.lexists(SITE) or owned(SITE)), "Unexpected site ownership.")
    previous=SITE.read_bytes() if SITE.exists() else None
    check(not sites or sites==[str(SITE)], "Existing custom vhost. No changes made. Review reported file names.")
    if previous is not None:
        check(previous in [render(u,a,z,COMMON).encode() for u,a in ((WAIT,BLOCK),(USER,BLOCK),(USER,ADMIN))
                           for z in ("",ZONES)],"Existing custom file. No changes made.")
        check(ready or b"proxy_pass" not in previous,"Existing routes retained pending backend checks.")
        check(allowed or b"admin-allowlist" not in previous,"Existing admin routes retained pending ACL checks.")
    if not sites:
        check(not any(tls_ok(n) for n in NAMES),"A valid TLS site exists. Review the current listener first.")
    other=dump
    if previous:
        other=other.replace(previous.decode().strip(),"")
    zones=ZONES if ready else ""
    if ready and "zone=cosmicforge_vps_api:" in other:
        check(ZONES.strip() in other, "Review existing rate limits and origins.")
        zones=""
    conf=render(USER if ready else WAIT, ADMIN if allowed else BLOCK,zones,COMMON)
    if previous == conf.encode() and all(tls_ok(n) for n in NAMES):
        print("TLS already active. No Nginx edits needed.")
        return
    ensure_cert()
    check(not os.path.lexists(STATE/"lock") and (not ready or verify_release(report)) and (not allowed or admin_allowed()), "Backend state changed.")
    if previous:
        backup=Path(tempfile.mkdtemp(prefix="cftradex-nginx-",dir="/root"))/SITE.name
        backup.write_bytes(previous)
        print("Saved previous site at",backup)
    activate(conf,previous,ready,allowed)
    print("TLS installed. User API:", "routed" if ready else "maintenance until backend acceptance",
          "| Admin API:", "restricted by existing ACL" if allowed else "blocked pending acceptance and approved ACL")
    print("No bot, trading, database, or credential settings changed.")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repair",action="store_true")
    args=parser.parse_args()
    try:
        if os.geteuid()!=0:
            raise RuntimeError("Run under sudo on the VPS.")
        with open("/run/cftradex-api-repair.lock","a") as guard:
            fcntl.flock(guard,fcntl.LOCK_EX|fcntl.LOCK_NB)
            main(args.repair)
    except (OSError,RuntimeError,ValueError,subprocess.SubprocessError) as err:
        print("STOP:",str(err) if isinstance(err,RuntimeError) else type(err).__name__,file=sys.stderr)
        sys.exit(1)
