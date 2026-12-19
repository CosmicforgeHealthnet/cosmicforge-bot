#!/usr/bin/env python3
"""Operator-assisted recovery of CF TradeX run 126 only. No shell for Actions."""
import fcntl
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import re
import importlib.util
import subprocess
import sys
import tempfile
import time
from urllib.request import Request, urlopen

TARGET = "cb9458964d65309ed1ad6d0ff4c1d98b937f1bc9"
FROM = "8a68d9869c7a90b4bddb84a6f7fe12504f190a3b"
TOOLS = "e50271392647cc4d7c15ef941b9bf0eb19d40c22"
RUN = 50353890419
REPO = "CosmicforgeHealthnet/cosmicforge-bot"
STATE = Path("/var/lib/cosmicforge-trading/deploy-state")
LIB = Path("/usr/local/lib/cosmicforge-trading")
INVOCATIONS = {
    "81c6402": "c01855ba55294855b578a8a0ab4416ec",
    "cb94589": "02f97072ed8540b2a225cac037bebdc9",
}
SIGNALS = {
    "REVIEW_MISMATCH_OR_EXPIRED": "Stale or mismatched venue review",
    "MISSING_REVIEW": "Missing root-only venue review",
    "CI_REJECTED": "CI verification refused",
    "MAIN_CHANGED": "main branch tip|current main revision|no longer.*main",
    "LOCK": "another operation holds",
    "HOST_FILES": "Reviewed host file differs",
    "MOUNT": "Unexpected (existing revocation anchor|mount)",
    "DATABASE_TARGET": "PLATFORM_DATABASE_URL must target",
    "AUTH": "Permission denied|HTTP Error (401|403)",
    "DNS": "Temporary failure in name resolution|no such host",
    "DOWNLOAD": "failed to fetch|failed to download|ReadTimeout|TLS handshake timeout|i/o timeout",
    "BUILD": "failed to solve|failed to build",
    "DISK": "no space left on device",
    "SECRETS": "assert_production_secrets|assert_broker_encryption_configured|Unsafe acceptance profile",
    "RELEASE_GATE": "release gate refused|never accepted|release gate timed out",
    "HEALTH": "health verification timed out|post-deploy health check failed",
}


def require(ok, reason):
    if not ok:
        raise SystemExit("STOP: " + reason)


def cmd(*args, seconds=35):
    return subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True,
                          check=True, timeout=seconds).stdout


def git(*args):
    return cmd("runuser", "-u", "cftrading", "--", "git", "-c", "core.hooksPath=/dev/null",
               "-C", "/opt/cosmicforge-trading/repo", *args)


def pinned(directory, name, digest):
    data = git("show", f"{TOOLS}:deploy/vps/{name}")
    require(hashlib.sha256(data).hexdigest() == digest, "helper digest mismatch")
    path = Path(directory) / name
    path.write_bytes(data)
    spec = importlib.util.spec_from_file_location("cf_operator", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return vars(module)


def markers(log):
    return [label for label, pattern in SIGNALS.items() if re.search(pattern, log, re.I)]


def diagnostic(unit):
    result = subprocess.run(["journalctl", "--no-pager", "-o", "cat", "-n", "200",
                             "_SYSTEMD_INVOCATION_ID=" + unit], capture_output=True, timeout=15)
    return markers(result.stdout.decode(errors="replace"))


def last():
    p = STATE / "last_result.json"
    if not p.exists():
        return {}
    rec = json.loads(p.read_bytes())
    for k in ("status", "phase", "to_tag", "serving_tag"):
        if not re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", str(rec.get(k, ""))):
            rec[k] = "unknown"
    return rec


def attest(previous, answer, now):
    require(previous == FROM and answer == "NO_EXPOSURE", "no current operator confirmation")
    require((STATE/"current_tag").read_text().strip() == previous, "serving release changed")
    require(not os.path.lexists(STATE/"lock"), "deployment active")
    proof = STATE/"venue-review"
    if os.path.lexists(proof):
        require(not proof.is_symlink() and proof.is_file() and proof.stat().st_uid == 0
                and proof.stat().st_mode & 0o777 == 0o600, "unsafe previous review")
        fields = proof.read_text().split()
        require(len(fields) == 4 and fields[0] == previous and fields[2] == "NO_EXPOSURE"
                and fields[3].isdigit() and int(fields[3]) <= now, "review the existing evidence")
        if fields[1] == TARGET and now-int(fields[3]) < 300:
            return
        with tempfile.NamedTemporaryFile(dir=STATE, prefix=".previous-review-",delete=False) as copy:
            copy.write(proof.read_bytes())
    with tempfile.NamedTemporaryFile(dir=STATE, delete=False, mode="w") as f:
        f.write(f"{previous} {TARGET} NO_EXPOSURE {now}\n")
        os.fchmod(f.fileno(), 0o600)
    os.replace(f.name, proof)


def verify_run(audit):
    path = audit["CONFIG"]/"secrets/github_actions_reader"
    require(audit["owned"](path, private=True), "Actions reader permissions")
    def read(part):
        url = f"https://api.github.com/repos/{REPO}/actions/runs/{RUN}{part}"
        req = Request(url)
        req.add_unredirected_header("Authorization", "Bearer " + path.read_text().strip())
        with urlopen(req, timeout=25) as response:
            require(response.url == url, "unexpected GitHub redirect")
            return json.load(response)
    run = read("")
    jobs = read("/jobs?filter=latest&per_page=100")["jobs"]
    passed = {j["name"] for j in jobs if j["run_id"] == RUN and j["head_sha"] == TARGET
              and j["status"] == "completed" and j["conclusion"] == "success"}
    require(run["id"] == RUN and run["head_sha"] == TARGET and run["head_branch"] == "main"
            and run["event"] == "push" and run["path"] == ".github/workflows/ci.yml"
            and run["repository"]["full_name"] == run["head_repository"]["full_name"] == REPO
            and run["status"] == "completed" and run["conclusion"] == "failure"
            and audit["REQUIRED_JOBS"] <= passed and any(j["name"] == "Deploy tested main revision to VPS"
            and j["conclusion"] == "failure" and j["head_sha"] == TARGET and j["run_id"] == RUN
            for j in jobs), "run 126 must have eight successful tests and a failed release")
    print("GitHub run 126: eight successful checks, only deployment to retry.")


def wait_ready():
    end = time.monotonic() + 3600
    seen = False
    while time.monotonic() < end:
        if os.path.lexists(STATE/"lock"):
            if not seen:
                print("Release lock acquired. Checking for acceptance.", flush=True)
            seen = True
        elif (STATE/"current_tag").read_text().strip() == TARGET:
            return
        elif seen:
            time.sleep(2)
            if (STATE/"current_tag").read_text().strip() == TARGET:
                return
            result = last()
            print("Latest status:", result.get("status"), result.get("phase"))
            report = cmd("journalctl", "-u", f"cosmicforge-release-{TARGET}.service",
                         "-n", "150", "--no-pager", "-o", "cat")
            print("Release markers:", markers(report.decode(errors="replace")))
            raise SystemExit("Release stopped. No gateway changes.")
        time.sleep(2)
    raise SystemExit("Wait expired. No gateway changes.")


def recover(directory):
    require(os.geteuid() == 0 and cmd("hostname","-s").strip() == b"vmi3813065", "wrong host")
    require(not os.path.lexists(STATE/"lock"), "existing deployment in progress")
    state = last()
    print("Last recorded deployment:", {k:state.get(k) for k in ("status","phase","serving_tag","to_tag")})
    findings = {}
    for sha, unit in INVOCATIONS.items():
        signs = findings[sha] = diagnostic(unit)
        print(sha, signs or ["NO_KNOWN_MARKER"])
    previous = (STATE/"current_tag").read_text().strip()
    require(previous in (FROM, TARGET), "unexpected current release")
    gateway = pinned(directory,"portal-gateway.py","2d7979d007c733c227dcf9a39822449f8c8164ad6e02190373855338b8850a5d")
    # The reviewed routing helper was originally pinned to the preceding build.
    # Both acceptance and live health must now match the exact tested main SHA.
    gateway["SHA"] = TARGET
    require(gateway["SITE"].is_file() and not gateway["SITE"].is_symlink()
            and "return 503;" in gateway["SITE"].read_text(), "check the existing gateway manually")
    audit = pinned(directory,"audit-host.py","09e59fded7984825ea861bfd5442ef2c192bd73e06d926e7990c47db84b2eaf8")
    if previous != TARGET:
        signs = findings[TARGET[:7]]
        require("REVIEW_MISMATCH_OR_EXPIRED" in signs or "MISSING_REVIEW" in signs,
                "review latest journal before retrying")
        require(state.get("status") not in {"ROLLBACK_FAILED","REJECTED_NO_SAFE_BASELINE","REJECTED_NO_PREVIOUS"},
                "previous failure needs operator recovery")
        require(git("rev-parse", TARGET+"^{commit}").decode().strip()==TARGET, "target not available locally")
        # audit.reader expects an entirely green push. A deploy-only retry
        # instead requires the failed run and its eight green jobs, checked above.
        verify_run(audit)
        report = audit["audit"](TARGET, RUN)
        blocked = [k for k,v in report.items() if v != "PASS" and not k.endswith("fingerprint")
                   and k not in {"actions_reader","supervised_services","order_switches_in_containers","revision_in_state"}]
        require(not blocked, "inspect " + ", ".join(blocked))
        require(report["revision_in_state"] == FROM, "unexpected host state")
        rows = audit["containers"]()
        require(audit["collections"].Counter(row[1] for row in rows) == audit["EXPECTED"]
                and all(health == "healthy" for _,name,health,_ in rows if name != "healthcheck"),
                "inspect unhealthy or stopped service before retry")
        status = json.loads(cmd("docker","exec","cosmicforge-trading-healthcheck-1","python","-c",
                           "import urllib.request;print(urllib.request.urlopen('http://bot-trading:8000/health',timeout=6).read().decode())"))
        require("cati_simulation" in status and "production_configuration" not in status,
                "unexpected existing runtime profile")
        flags = cmd("docker","inspect","--format","{{json .Config.Env}}","cosmicforge-trading-bot-trading-1")
        keys = dict(v.split("=",1) for v in json.loads(flags) if "=" in v)
        require(all(keys.get(k,"").lower()=="false" for k in ("DEMO_ORDER_SUBMISSION_ENABLED","LIVE_ORDER_SUBMISSION_ENABLED")),
                "review current trading gates")
        require(not (STATE/"vps-accepted-tags").exists() or previous not in (STATE/"vps-accepted-tags").read_text().splitlines(), "inspect existing acceptance")
        require(gateway["PROXY"] and Path(gateway["PROXY"]).is_file(), "missing systemd socket proxy")
        print("Host controls and simulation checked. No credentials or raw logs printed.")
    else:
        gateway["ready"]()
    ip = input("Admin public IPv4 (Enter keeps admin access closed): ").strip()
    if ip:
        addr = ipaddress.IPv4Address(ip)
        require(addr.is_global and not addr.is_multicast, "use a single trusted public IPv4")
    if previous != TARGET:
        print("Only proceed if you have verified no connected broker exposure, positions, pending or conditional orders.")
        answer = input("Type NO_EXPOSURE to confirm now, or press Enter to stop: ").strip()
        require(git("ls-remote","--exit-code","origin","refs/heads/main").decode().split()[0] == TARGET, "main changed")
        attest(previous, answer, int(time.time()))
        print("READY FOR RETRY 126. Leave this terminal open. Waiting for GitHub.", flush=True)
        wait_ready()
    gateway["ready"]()
    print("Backend DEPLOYED, READY and HEALTHY. Enabling private API relays.")
    gateway["apply"](ip)
    if not ip:
        print("Admin access remains closed.")


if __name__ == "__main__":
    os.umask(0o077)
    os.environ["PATH"] = "/usr/sbin:/usr/bin:/sbin:/bin"
    os.chdir("/")
    try:
        with open("/run/cftradex-gateway.lock","a") as lock, tempfile.TemporaryDirectory(dir="/root") as directory:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            recover(directory)
    except subprocess.CalledProcessError as e:
        sys.exit(f"STOP: {Path(e.cmd[0]).name} exit {e.returncode}. No raw output shown.")
    except RuntimeError as e:
        sys.exit("STOP: " + str(e))
    except (OSError,ValueError,KeyError,subprocess.TimeoutExpired) as e:
        sys.exit("STOP: "+type(e).__name__+" during "+str(sys.exc_info()[2].tb_lineno))
