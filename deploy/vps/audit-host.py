#!/usr/bin/env python3
"""Read-only inventory for the existing CF TradeX VPS. Never print raw command output."""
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
    "vps/sshd.conf vps/sudoers vps/nginx-common.inc vps/nginx-user.inc vps/nginx-admin.inc vps/nginx-zones.conf "
    "vps/production-diagnostics.py"
).split()
EXPECTED = {"postgres": 1, "bot-trading": 1, "bot-api": 2, "user-backend": 1,
            "admin-backend": 1, "ops-tick": 1, "healthcheck": 1}


def command(*args):
    return subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True, check=True,
                          timeout=30, text=True, env={"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LC_ALL": "C"}).stdout


def git(*args):
    return command("runuser", "-u", "cftrading", "--", "env",
                   "GIT_SSH_COMMAND=ssh -i /opt/cosmicforge-trading/.ssh/github_deploy -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=10",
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
    expected = [f'(root) NOPASSWD: {ROOT}/vps/queue-release.sh ""',
                f"(root) NOPASSWD: /usr/bin/python3 -I {ROOT}/vps/bundle-supervisor.py diagnostics"]
    return sorted(s.strip() for s in grants if s.strip()) == sorted(expected)


def matching_file(revision, name, path):
    return (owned(path) and
            hashlib.sha256(path.read_bytes()).hexdigest() ==
            hashlib.sha256(git("show", f"{revision}:deploy/{name}").encode()).hexdigest())


def active_bundle():
    pointer = ROOT / "active"
    if not os.path.lexists(pointer):
        return ROOT  # Legacy host, before the one-time supervisor bootstrap.
    if not pointer.is_symlink() or pointer.lstat().st_uid != 0:
        raise ValueError("invalid active host bundle pointer")
    target = pointer.resolve(strict=True)
    if target.parent != ROOT / "bundles" or not re.fullmatch(r"[a-f0-9]{64}", target.name):
        raise ValueError("active bundle is outside the approved store")
    for directory in (ROOT / "bundles", target):
        info = directory.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            raise ValueError("unsafe active bundle directory")
    return target


def bundle_matches(revision):
    active = active_bundle()
    if active == ROOT:
        return all(matching_file(revision, name, ROOT / name) for name in BUNDLE)
    stable = {"vps/queue-release.sh", "vps/request-release.sh", "vps/sshd.conf",
              "vps/sudoers", "vps/bundle-supervisor.py", "vps/nginx-common.inc",
              "vps/nginx-user.inc", "vps/nginx-admin.inc", "vps/nginx-zones.conf"}
    dynamic = (set(BUNDLE) - stable) | {"containers/live-release.Dockerfile"}
    return (all(matching_file(revision, name, ROOT / name) for name in stable)
            and all(matching_file(revision, name, active / name) for name in dynamic))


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
    for line in command("docker", "exec", "cosmic_gateway_dev","nginx","-T").splitlines():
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
    record("restricted_sudo", lambda: restricted_sudo(command("sudo", "-n", "-l", "-U", "cfdeploy")))
    record("outbound_git", lambda: git("ls-remote", "--exit-code", f"git@github.com:{REPO}.git",
                                       "refs/heads/main").strip() == revision + "\trefs/heads/main")
    record("actions_reader", lambda: reader(revision, run_id))
    record("bundle_matches", lambda: bundle_matches(revision))
    for file, path in (("sshd.conf", "/etc/ssh/sshd_config.d/90-cosmicforge-trading-ci.conf"),
                       ("sudoers", "/etc/sudoers.d/cosmicforge-trading-ci")):
        record(file, lambda: matching_file(revision, "vps/" + file, Path(path)))
    record("executable_launchers", lambda: all(os.access(ROOT / "vps" / name, os.X_OK)
                                              for name in ("request-release.sh", "queue-release.sh"))
           and os.access(active_bundle() / "vps/release.sh", os.X_OK))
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


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("revision")
    parser.add_argument("run_id", type=int)
    args = parser.parse_args()
    if os.geteuid() or not re.fullmatch("[a-f0-9]{40}", args.revision) or args.run_id <= 0:
        parser.error("Use a trusted root session, exact main SHA and successful main run ID")
    print(json.dumps(audit(args.revision, args.run_id), indent=2))

