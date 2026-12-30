#!/usr/bin/env python3
"""Read-only production snapshot. Only fixed labels, counts and revisions leave the VPS."""
from collections import Counter
from datetime import datetime, timezone
import fcntl
import json
import math
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import time

PROJECT = "cosmicforge-trading"
STATE = Path("/var/lib") / PROJECT / "deploy-state"
BACKUPS = Path("/var/backups") / PROJECT
DOCKER = "/usr/bin/docker"
ENV = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LC_ALL": "C"}
SERVICES = {"postgres": 1, "bot-trading": 1, "bot-api": 2, "user-backend": 1,
            "admin-backend": 1, "ops-tick": 1, "healthcheck": 1}
SHA = re.compile(r"[0-9a-f]{40}")
CONTAINER = re.compile(r"[0-9a-f]{64}")
FAILURES = (OSError, ValueError, TypeError, KeyError, subprocess.SubprocessError)
SCHEMA = "cftradex.production-diagnostics/1"
MONITOR_ROOT = STATE / "production-monitor"
MONITOR_UNIT = "cftradex-production-diagnostics"
MONITOR_RUNTIME = Path("/run") / MONITOR_UNIT
VENUES = ("BINANCE", "BYBIT", "BINGX", "OANDA", "IBKR", "IBKR_TWS", "MT4", "MT5", "MT_BRIDGE", "OTHER")
BROKER_COUNTS = ("connected", "missing_or_stale", "scope_mismatch", "authenticated_reads", "balance_reads",
                 "position_books", "open_positions", "ordinary_books", "ordinary_orders", "conditional_books",
                 "conditional_orders", "combined_order_books", "combined_orders", "order_snapshot_accounts",
                 "order_snapshot_rows", "unmanaged_accounts", "strategy_reconciled")
RUNTIME_COUNTS = ("protection_uncertain", "rate_budget_scopes", "rate_budget_exhausted_scopes",
                  "recent_rate_denial_buckets", "local_open_positions", "unresolved_submissions")
PLATFORM_COUNTS = ("invalid_indexes", "open_unvalidated_constraints", "live_assignments", "active_workers",
                   "open_critical_alerts", "recent_alert_deliveries", "active_oncall_members", "database_bytes",
                   "connections", "deadlocks_total", "blocks_read_total", "blocks_hit_total", "commits_total",
                   "rollbacks_total")

# The account projection is the same snapshot written by the canonical broker cycle.
# Query it in a read-only transaction inside the owner container. Export only
# aggregate evidence, including missing per-book coverage. Avoid new venue calls.
RUNTIME_DB = """
from collections import Counter
from decimal import Decimal
import json
import sqlite3
import time
from shared_lib.persistence.sql.platform_schema import all_migrations

def book_counts(doc, venue):
    if doc.get("status") != "SYNCED" or doc.get("credential") != "READY":
        return {}
    balance = doc.get("balance")
    positions = doc.get("positions")
    out = {"authenticated_reads": 1}
    if isinstance(balance, dict):
        try:
            if Decimal(str(balance["equity"])).is_finite():
                out["balance_reads"] = 1
        except (ArithmeticError, KeyError):
            pass
    if isinstance(positions, list):
        try:
            quantities = [Decimal(str(p["positionAmt"])) for p in positions]
            if all(q.is_finite() for q in quantities):
                out.update(position_books=1, open_positions=sum(q != 0 for q in quantities))
        except (ArithmeticError, KeyError, TypeError):
            pass
    evidence = doc.get("account_reconciliation") or {}
    orders_age = evidence.get("orders_observed_at")
    if type(orders_age) is int and 0 <= now - orders_age <= 120000:
        ordinary, conditional = evidence.get("ordinary_order_count"), evidence.get("conditional_order_count")
        if type(ordinary) is int and ordinary >= 0 and type(conditional) is int and conditional >= 0:
            # Bybit and BingX return combined books. Report combined coverage
            # instead of interpreting the separate zero as zero conditional orders.
            if venue == "BINANCE":
                out.update(ordinary_books=1, ordinary_orders=ordinary,
                           conditional_books=1, conditional_orders=conditional)
            else:
                out.update(combined_order_books=1, combined_orders=ordinary + conditional)
    elif doc.get("orders_read") == "ACCOUNT_WIDE" and isinstance(doc.get("orders"), list):
        out.update(order_snapshot_accounts=1, order_snapshot_rows=len(doc["orders"]))
    return out

now = int(time.time() * 1000)
venues = ("BINANCE", "BYBIT", "BINGX", "OANDA", "IBKR", "IBKR_TWS", "MT4", "MT5", "MT_BRIDGE", "OTHER")
with sqlite3.connect("file:/var/lib/cosmicforge/cosmicforge.db?mode=ro", uri=True, timeout=1) as db:
    db.execute("PRAGMA query_only=ON")
    db.execute("BEGIN")
    deadline = time.monotonic() + 5
    db.set_progress_handler(lambda: int(time.monotonic() >= deadline), 5000)
    by_venue = {}
    accounts = db.execute(
        "SELECT a.broker_id,a.environment,s.observed_at,s.document FROM broker_accounts a "
        "LEFT JOIN cati_production_state s ON s.account_id=a.id AND s.user_id=a.user_id "
        "WHERE lower(a.status) IN ('connected','active')"
    )
    for venue, environment, observed, document in accounts:
        venue = str(venue).upper()
        venue = venue if venue in venues else "OTHER"
        summary = by_venue.setdefault(venue, Counter())
        summary["connected"] += 1
        if not isinstance(observed, int) or not 0 <= now - observed <= 120000:
            summary["missing_or_stale"] += 1
            continue
        doc = json.loads(document)
        if str(doc.get("environment")).upper() != str(environment).upper() or doc.get("broker") != venue:
            summary["scope_mismatch"] += 1
            continue
        summary.update(book_counts(doc, venue))
        account = doc.get("account_reconciliation") or {}
        summary["unmanaged_accounts"] += account.get("status") in (
            "UNMANAGED_BROKER_EXPOSURE", "LOCAL_LINEAGE_REQUIRES_OWNER")
        summary["strategy_reconciled"] += doc.get("reconciliation_status") == "SYNCED"
    tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    optional = {
        "protection_uncertain": ("cati_production_protection_uncertainty",
                                 "SELECT count(*) FROM cati_production_protection_uncertainty", ()),
        "rate_budget_scopes": ("cati_rate_budgets", "SELECT count(*) FROM cati_rate_budgets", ()),
        "rate_budget_exhausted_scopes": ("cati_rate_budgets",
            "SELECT count(*) FROM cati_rate_budgets WHERE observed_used >= observed_limit AND "
            "observed_at_ms BETWEEN ? AND ?", (now - 120000, now)),
        "recent_rate_denial_buckets": ("cati_rate_denials",
            "SELECT count(*) FROM cati_rate_denials WHERE last_at_ms BETWEEN ? AND ?", (now - 1200000, now)),
    }
    metrics = {key: db.execute(query, args).fetchone()[0] if table in tables else None
               for key, (table, query, args) in optional.items()}
    metrics["local_open_positions"] = db.execute("SELECT count(*) FROM positions WHERE status='OPEN'").fetchone()[0]
    metrics["unresolved_submissions"] = db.execute(
        "SELECT count(*) FROM pending_entries WHERE state!='OPEN_FAILED' AND submit_state='SUBMIT_UNKNOWN'"
    ).fetchone()[0]
    try:
        integrity = db.execute("PRAGMA quick_check(1)").fetchone() == ("ok",)
        integrity_state = "VERIFIED" if integrity else "INTEGRITY_REVIEW"
    except sqlite3.OperationalError as exc:
        integrity = None
        error_code = getattr(exc, "sqlite_errorcode", 0) & 0xFF
        integrity_state = {sqlite3.SQLITE_INTERRUPT: "BUDGET_INTERRUPTED", sqlite3.SQLITE_BUSY: "LOCK_UNAVAILABLE",
                           sqlite3.SQLITE_LOCKED: "LOCK_UNAVAILABLE"}.get(error_code, "IO_UNAVAILABLE")
    print(json.dumps({"sqlite_quick_check": integrity, "sqlite_quick_check_state": integrity_state,
                      "broker_aggregates": by_venue, "metrics": metrics,
                      "expected_migrations": [[m.version, m.checksum()] for m in all_migrations()]}))
"""

PLATFORM_DB = """
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '4s';
SET LOCAL lock_timeout = '1s';
SELECT json_build_object(
  'migrations', (SELECT json_agg(json_build_array(version, checksum) ORDER BY version)
                  FROM platform_schema_migrations),
  'invalid_indexes', (SELECT count(*) FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid
                      JOIN pg_namespace n ON n.oid = c.relnamespace
                      WHERE n.nspname = 'public' AND NOT i.indisvalid),
  'open_unvalidated_constraints', (SELECT count(*) FROM pg_constraint c
                                   JOIN pg_namespace n ON n.oid = c.connamespace
                                   WHERE n.nspname = 'public' AND NOT c.convalidated),
  'live_assignments', (SELECT count(*) FROM platform_account_assignments WHERE worker_id IS NOT NULL
                       AND released_at IS NULL AND expires_at > extract(epoch FROM now()) * 1000),
  'active_workers', (SELECT count(*) FROM platform_workers WHERE state = 'ACTIVE'
                     AND heartbeat_at BETWEEN extract(epoch FROM now()) * 1000 - 120000
                                          AND extract(epoch FROM now()) * 1000),
  'open_critical_alerts', (SELECT count(*) FROM ops_alerts WHERE status <> 'RESOLVED' AND severity = 'CRITICAL'),
  'recent_alert_deliveries', (SELECT count(*) FROM ops_alert_deliveries WHERE sent_at
                             BETWEEN extract(epoch FROM now()) * 1000 - 1200000 AND extract(epoch FROM now()) * 1000),
  'active_oncall_members', (SELECT count(*) FROM ops_oncall_members WHERE removed_at IS NULL),
  'database_bytes', pg_database_size(current_database()),
  'connections', numbackends, 'deadlocks_total', deadlocks,
  'blocks_read_total', blks_read, 'blocks_hit_total', blks_hit,
  'commits_total', xact_commit, 'rollbacks_total', xact_rollback
) FROM pg_stat_database WHERE datname=current_database();
ROLLBACK;
"""


def command(*args, timeout=10):
    return subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True, check=True,
                          env=ENV, text=True, errors="replace", timeout=timeout).stdout


def docker(*args, timeout=10):
    return command(DOCKER, *args, timeout=timeout)


def read_json(payload, max_bytes=96 * 1024):
    if len(payload) > max_bytes:
        raise ValueError("Oversized observation")
    result = json.loads(payload)
    if not isinstance(result, dict):
        raise ValueError("Unexpected observation")
    return result


def digits(value):
    return value if type(value) is int and value >= 0 else None


def number(value):
    return value if type(value) in (float, int) and 0 <= value <= 10**18 and math.isfinite(value) else None


def boolean(value):
    return value if type(value) is bool else None


def choice(value, alternatives):
    return value if isinstance(value, str) and value in alternatives else None


def revision(value):
    return value if isinstance(value, str) and SHA.fullmatch(value) else None


def nested(value, key):
    item = value.get(key)
    return item if isinstance(item, dict) else {}


def counters(data, names):
    return {name: digits(data.get(name)) for name in names}


def private_file(path, limit):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022 or info.st_size > limit:
        raise ValueError("Unsafe state file")
    return path.read_text()


def containers():
    ids = docker("ps", "--no-trunc", "-aq", "--filter", f"label=com.docker.compose.project={PROJECT}").split()
    if len(ids) > 24 or any(not CONTAINER.fullmatch(cid) for cid in ids):
        raise ValueError("Unexpected container inventory")
    if not ids:
        return []
    template = ('{{json (index .Config.Labels "com.docker.compose.service")}} {{.State.Running}} '
                '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}} {{.RestartCount}} '
                '{{json (index .Config.Labels "org.opencontainers.image.revision")}}')
    rows = []
    result = docker("inspect", "-f", template, *ids).splitlines()
    if len(result) != len(ids):
        raise ValueError("Container inventory changed")
    for cid, line in zip(ids, result, strict=True):
        service, running, health, restarts, image_revision = line.split()
        name = choice(json.loads(service), {*SERVICES, "migrate", "bot-trading-assigned"}) or "other"
        if name == "migrate" and running == "false":
            continue  # historical completed migration container
        rows.append((cid, name, {"running": running == "true",
                                "health": choice(health, {"none", "starting", "healthy", "unhealthy"}),
                                "restarts": digits(int(restarts)), "image_revision": revision(json.loads(image_revision))}))
    return rows


def metrics(rows):
    running = {cid: entry for cid, _, entry in rows if entry["running"]}
    if not running:
        return
    template = "{{.ID}} {{.CPUPerc}} {{.MemPerc}} {{.PIDs}}"
    sample = docker("stats", "--no-stream", "--no-trunc", "--format", template, *running, timeout=15)
    for line in sample.splitlines():
        cid, cpu, memory, processes = line.split()
        if cid in running:
            running[cid].update(cpu_pct=number(float(cpu.removesuffix("%"))),
                                memory_pct=number(float(memory.removesuffix("%"))),
                                processes=digits(int(processes)))


def log_counts(cid):
    # Read a bounded tail. Split the Docker stdout/stderr streams only for
    # classification. Neither content, logger names nor exception text leave the host.
    result = subprocess.run([DOCKER, "logs", "--since", "20m", "--tail", "200", cid],
                            stdin=subprocess.DEVNULL, capture_output=True, check=True,
                            env=ENV, text=True, errors="replace", timeout=5)
    lines = result.stdout.splitlines() + result.stderr.splitlines()
    patterns = {
        "error_lines": r"(?i)(?:^|\s|\[)(?:error|critical)(?:\s|:|\])",
        "warning_lines": r"(?i)(?:^|\s|\[)(?:warning|warn)(?:\s|:|\])",
        "protection_review_lines": r"PROTECTION_STATE_UNKNOWN_OPERATOR_REVIEW",
        "rate_limit_lines": r"RATE_LIMIT_BACKOFF|RATE_LIMIT_EXCEEDED",
    }
    return {"sampled_lines": len(lines), **{key: sum(bool(re.search(pattern, line)) for line in lines)
                                           for key, pattern in patterns.items()}}


LOG_SERVICES = ("bot-trading", "ops-tick", "user-backend", "admin-backend", "healthcheck")
LOG_COUNTERS = ("sampled_lines", "error_lines", "warning_lines", "protection_review_lines", "rate_limit_lines")


def runtime_log_counts(rows, observe):
    """Preserve bounded evidence from every existing log sample, even on inventory drift.

    Positive counts from a partial set are lower bounds; a zero requires that
    every inventoried container of the service contributed that counter.
    No extra service, log line, or container identity is exported.
    """
    result = {}
    for name in LOG_SERVICES:
        entries = [(cid, entry) for cid, service, entry in rows if service == name]
        if not entries:
            continue
        samples = [observe("logs_" + name.replace("-", "_"), lambda cid=cid: log_counts(cid))
                   if entry["running"] else None for cid, entry in entries]
        valid = [sample for sample in samples if isinstance(sample, dict)
                 and all(type(sample.get(key)) is int and sample[key] >= 0 for key in LOG_COUNTERS)]
        counts = {key: sum(sample[key] for sample in valid) for key in LOG_COUNTERS}
        complete = len(valid) == len(entries)
        result[name] = {"inventory_containers": len(entries), "sampled_containers": len(valid),
                        **{key: count if complete or count > 0 else None for key, count in counts.items()}}
    return result


def runtime_health(cid):
    data = read_json(docker("exec", cid, "curl", "--max-time", "8", "--max-filesize", "98304",
                            "-fsS", "http://127.0.0.1:8000/health"))
    config = nested(data, "production_configuration")
    runtime = nested(data, "runtime")
    scheduler = nested(runtime, "scheduler")
    lease = nested(runtime, "lease")
    trading = nested(data, "trading")
    sealed = boolean(data.get("broker_mutations_disabled"))
    live_build = config.get("LIVE BUILD")
    capable = live_build == "LIVE_BUILD_CAPABLE" if isinstance(live_build, str) else None
    live_gate = boolean(data.get("live_system_gate"))
    live_reduction = False if sealed is True else None
    if sealed is False and live_gate is not None and capable is not None:
        live_reduction = live_gate or capable
    return {
        "revision": revision(data.get("runtime_revision")),
        "role": choice(data.get("process_role"), {"trading", "api"}),
        "execution_mode": choice(data.get("execution_mode"), {"live", "paper", "replay"}),
        "cati_mode": choice(config.get("CATI_MODE"), {"OFF", "SHADOW", "DEMO", "PAPER", "LIVE"}),
        "database_role": choice(config.get("DATABASE ROLE"), {"PRODUCTION", "STAGING", "TEST"}),
        "live_build_capable": capable,
        "demo_transport_policy_allows_reduction": not sealed if sealed is not None else None,
        "live_transport_policy_allows_reduction": live_reduction,
        **{key: boolean(data.get(key)) for key in ("demo_system_gate", "live_system_gate", "broker_mutations_disabled")},
        "demo_config_enabled": boolean(config.get("DEMO_ORDER_SUBMISSION_ENABLED")),
        "live_config_enabled": boolean(config.get("LIVE_ORDER_SUBMISSION_ENABLED")),
        "state": choice(runtime.get("state"), {"STARTING", "HEALTHY", "FAILING", "STOPPING", "UNSUPERVISED"}),
        "lease_owned": boolean(lease.get("held_by_this_process")),
        "lease_heartbeat_age_seconds": number(lease.get("heartbeat_age_seconds")),
        "uptime_seconds": number(runtime.get("uptime_seconds")),
        "runner_alive": boolean(scheduler.get("runner_loop_alive")),
        "cati_task_alive": boolean(data.get("cati_production_running")),
        "cycles_completed": digits(scheduler.get("cycles_completed")),
        "broker_cycle_integrity": choice(scheduler.get("broker_cycle_integrity"),
                                         {"HEALTHY", "AWAITING_CYCLE", "FAILED"}),
        "last_cycle_age_seconds": number(scheduler.get("last_cycle_completed_age_seconds")),
        "collector_heartbeat_age_seconds": number(nested(runtime, "market_data").get("collector_heartbeat_age_seconds")),
        "market_data": choice(data.get("market_data_status"), {"COLLECTING", "STALE", "RATE_LIMIT_BACKOFF"}),
        "decision_age_seconds": number(nested(trading, "latest_decision").get("age_seconds")),
        "broker_sync_max_age_seconds": number(trading.get("broker_sync_max_age_seconds")),
        "risk_health": choice(data.get("risk_engine_health"), {"HEALTHY", "AWAITING_ACCOUNT_RISK"}),
        "account_reconciliation": choice(data.get("broker_account_reconciliation_health"), {"SYNCED", "NOT_SYNCED", "NO_ACCOUNTS"}),
        "kill_switch_accounts": digits(trading.get("kill_switch_engaged_accounts")),
        "auto_trading_accounts": digits(trading.get("auto_trading_enabled_accounts")),
        "kill_switch_closes_positions": boolean(nested(data, "risk").get("kill_switch_close_positions")),
        **{key: digits(data.get(key)) for key in ("discovered_accounts", "demo_accounts", "live_accounts",
            "synced_accounts", "read_only_reconciled_accounts", "strategy_risk_ready_accounts",
            "blocked_accounts")},
    }


def platform_backup_observation():
    """Classify the latest archive header without exporting its path or contents.

    The sampler's existing sandbox and file ownership requirements are unchanged.
    A denied read is an unavailable observation, not an invalid archive.
    """
    report = {"platform_backup_header_verified": None, "platform_backup_age_seconds": None,
              "platform_backup_header_state": "IO_UNAVAILABLE", "platform_backup_read_denied_stage": None}
    stage = "DIRECTORY_ENUMERATION"
    try:
        with os.scandir(BACKUPS) as entries:
            valid = []
            for entry in entries:
                if re.fullmatch(r"platform-[0-9A-Za-z_.-]+\.dump", entry.name):
                    stage = "ENTRY_METADATA"
                    if entry.is_file(follow_symlinks=False):
                        valid.append((entry.stat(follow_symlinks=False), entry.path))
                    stage = "DIRECTORY_ENUMERATION"
        if not valid:
            report["platform_backup_header_state"] = "NO_REGULAR_ARCHIVE"
            return report
        _, backup = max(valid, key=lambda item: item[0].st_mtime)
        # Nonblocking open protects against a regular file being replaced by
        # a FIFO between enumeration and open; no symlink is followed.
        stage = "ARCHIVE_OPEN"
        fd = os.open(backup, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, "rb") as stream:
            stage = "ARCHIVE_METADATA"
            info = os.fstat(stream.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
                report["platform_backup_header_state"] = "UNTRUSTED_ARCHIVE"
                return report
            stage = "HEADER_READ"
            verified = stream.read(5) == b"PGDMP"
            report["platform_backup_header_verified"] = verified
            report["platform_backup_age_seconds"] = number(round(time.time() - info.st_mtime))
            report["platform_backup_header_state"] = "HEADER_VERIFIED" if verified else "INVALID_HEADER"
    except PermissionError:
        report["platform_backup_header_state"] = "READ_DENIED"
        report["platform_backup_read_denied_stage"] = stage
    except FileNotFoundError:
        report["platform_backup_header_state"] = "PATH_MISSING"
    except FAILURES:
        pass
    return report


def deployment(state):
    report = {"revision": None, "previous_revision": None, "accepted_revision": False,
              "last_release": None, "rollback_images_present": None,
              "platform_backup_header_verified": None, "platform_backup_age_seconds": None,
              "platform_backup_header_state": "IO_UNAVAILABLE"}
    report["revision"] = revision(private_file(state / "current_tag", 200).strip())
    try:
        report["previous_revision"] = revision(private_file(state / "previous_tag", 200).strip())
        report["accepted_revision"] = report["revision"] in private_file(state / "vps-accepted-tags", 512 * 1024).splitlines()
        result = read_json(private_file(state / "last_result.json", 96 * 1024))
        report["last_release"] = choice(result.get("status"), {"DEPLOYED", "ROLLED_BACK", "FAILED", "REJECTED",
                                                               "ROLLBACK_FAILED", "REJECTED_NO_SAFE_BASELINE"})
    except FAILURES:
        pass
    previous = report["previous_revision"]
    if previous:
        try:
            images = [f"cosmicforge/{service}:{previous}" for service in ("bot-backend", "user-backend", "admin-backend")]
            labels = docker("image", "inspect", "-f", '{{index .Config.Labels "org.opencontainers.image.revision"}}',
                            *images).splitlines()
            report["rollback_images_present"] = labels == [previous] * len(images)
        except FAILURES:
            report["rollback_images_present"] = False
    report.update(platform_backup_observation())
    return report


def deployment_lock(state):
    try:
        info = (state / "lock").lstat()
    except FileNotFoundError:
        return None
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
        raise ValueError("Invalid deployment lock")
    return info.st_dev, info.st_ino


def sampler_launch_failure(invocation):
    if not re.fullmatch(r"[a-f0-9]{32}", invocation) or invocation == "0" * 32:
        return "SERVICE_FAILED"
    try:
        output = command("/usr/bin/journalctl", "--boot", "--no-pager", "--output=cat", "--lines=12",
                         "--unit=" + MONITOR_UNIT + ".service", "_SYSTEMD_INVOCATION_ID=" + invocation, timeout=4)
    except FAILURES:
        return "SERVICE_FAILED"
    for line in output.splitlines():
        if "can't open file '" in line and "producer.py': [Errno 2]" in line:
            return "SCRIPT_PATH_MISSING"
        if "can't open file '" in line and "producer.py': [Errno 13]" in line:
            return "SCRIPT_PATH_UNREADABLE"
        if line == "Production observation invocation rejected":
            return "INVOCATION_REFUSED"
    return "SERVICE_FAILED"


# systemd manager's structured terminal start-job messages. This service is
# Type=oneshot without RemainAfterExit or ignored exit statuses: a successful
# start job finishes only after its ExecStart has completed.
SAMPLER_START_DONE = "39f53479d3a045ac8e11786248231fbf"
SAMPLER_START_FAILED = "be02cf6855d2428ba40df7e9d022f03d"


def previous_sampler_completion(started):
    """Read only the latest terminal start job from PID 1 in the current boot.

    During its own ExecStart, systemd resets the service's execution fields.
    The current publication cannot prove its own subsequent exit. Only an
    independently recorded terminal job strictly before this start can do so.
    """
    if started <= 0:
        return None
    unit = MONITOR_UNIT + ".service"
    try:
        # Same-field journal matches are ORed; all other fields are ANDed.
        # Fetch the newest success OR failure, never skip a newer failure.
        raw = command("/usr/bin/journalctl", "--boot", "--no-pager", "--lines=1",
                      "--output=json", "--output-fields=MESSAGE_ID,UNIT,_PID,JOB_TYPE,JOB_RESULT",
                      "_PID=1", "UNIT=" + unit, "JOB_TYPE=start",
                      "MESSAGE_ID=" + SAMPLER_START_DONE, "MESSAGE_ID=" + SAMPLER_START_FAILED,
                      timeout=4)
        event = read_json(raw, max_bytes=4096)
        if (event.get("_PID") != "1" or event.get("UNIT") != unit
                or event.get("JOB_TYPE") != "start"):
            return None
        timestamp = event.get("__MONOTONIC_TIMESTAMP")
        if not isinstance(timestamp, str) or not re.fullmatch(r"[0-9]{1,20}", timestamp):
            return None
        completed = int(timestamp)
        if not 0 < completed < started:
            return None
        age = number((time.monotonic_ns() // 1000 - completed) / 1_000_000)
        if age is None:
            return None
        message, result = event.get("MESSAGE_ID"), event.get("JOB_RESULT")
        if message == SAMPLER_START_DONE and result == "done":
            return "success", age
        if message == SAMPLER_START_FAILED and isinstance(result, str) and result and result != "done":
            return "failed", age
    except FAILURES:
        pass
    return None


def sampler_state():
    timer = command("/usr/bin/systemctl", "show", "--property=ActiveState", "--value",
                    MONITOR_UNIT + ".timer", timeout=4).strip()
    unit = command("/usr/bin/systemctl", "show", "--property=Result", "--property=ExecMainStatus",
                   "--property=ExecMainExitTimestampMonotonic", "--property=ExecMainStartTimestampMonotonic",
                   "--property=ActiveState", "--property=SubState", "--property=InvocationID",
                   MONITOR_UNIT + ".service", timeout=4)
    values = dict(line.split("=", 1) for line in unit.splitlines() if "=" in line)
    result = choice(values.get("Result"), {"success", "resources", "timeout", "exit-code", "signal",
                    "core-dump", "start-limit-hit", "watchdog", "protocol"})
    raw_status = values.get("ExecMainStatus")
    status = digits(int(raw_status)) if raw_status is not None else None
    exited = int(values.get("ExecMainExitTimestampMonotonic", "0"))
    age = number((time.monotonic_ns() // 1000 - exited) / 1_000_000) if exited > 0 else None
    if timer != "active":
        state = "TIMER_INACTIVE"
    elif result != "success":
        state = "SERVICE_FAILED"
        if result == "exit-code" and status == 203:
            state = "EXECUTION_REFUSED"
        elif result == "exit-code" and status == 2:
            state = sampler_launch_failure(values.get("InvocationID", ""))
    elif values.get("ActiveState") == "activating" and values.get("SubState") == "start":
        # ExecMainStatus=0 and Result=success can describe the not-yet-exited
        # invocation, not its predecessor. Neither is completion evidence.
        prior = previous_sampler_completion(int(values.get("ExecMainStartTimestampMonotonic", "0")))
        result, status, age = None, None, None
        if prior is None:
            state = "NO_COMPLETION"
        else:
            outcome, age = prior
            if outcome == "success":
                result = "success"
                state = "RECENT_COMPLETION" if age <= 420 else "STALE_COMPLETION"
            else:
                state = "SERVICE_FAILED"
    elif values.get("ActiveState") != "inactive" or age is None or status is None:
        state = "NO_COMPLETION"
    elif status != 0:
        state = "SERVICE_FAILED"
    else:
        state = "RECENT_COMPLETION" if age <= 420 else "STALE_COMPLETION"
    return {"state": state, "timer_active": timer == "active", "last_result": result,
            "last_exit_status": status, "last_completion_age_seconds": age}


def snapshot(supervised_revision=None, *, state=STATE):
    observed_at = round(time.time())
    flags = {}
    report = {"schema": SCHEMA, "observed_at_unix": observed_at, "checks": flags,
              "source": "SUPERVISED_RELEASE" if supervised_revision else "PERIODIC_SERVICE"}

    def observe(label, action):
        try:
            return action()
        except FAILURES:
            flags[label] = "UNAVAILABLE"
            return None

    def check(label, condition):
        flags[label] = "PASS" if condition else "REVIEW"

    deploy = observe("deployment", lambda: deployment(state)) or {}
    report["deployment"] = deploy
    start_lock = deployment_lock(state)
    inventory = observe("containers", containers)
    rows = inventory or []
    expected = deploy.get("revision")
    check("accepted_revision", bool(expected and deploy.get("accepted_revision")))
    check("rollback_inputs", deploy.get("rollback_images_present") is True
          and deploy.get("platform_backup_header_verified") is True)
    # Keep the aggregate verdict, while distinguishing the two read-only
    # subchecks without exposing image names, paths, or backup metadata.
    for name, field in (("rollback_images", "rollback_images_present"),
                        ("platform_backup_header", "platform_backup_header_verified")):
        value = deploy.get(field)
        flags[name] = "PASS" if value is True else "REVIEW" if value is False else "UNAVAILABLE"
    if inventory is not None:
        check("containers", Counter(service for _, service, _ in rows) == SERVICES
              and all(value["running"] and value["health"] == "healthy" for _, _, value in rows))
    check("container_revisions", bool(expected) and bool(rows)
          and all(value["image_revision"] == expected for _, service, value in rows if service != "postgres"))
    observe("resources", lambda: metrics(rows))
    if "resources" not in flags:
        check("resources", bool(rows) and all(all(entry.get(key) is not None
              for key in ("cpu_pct", "memory_pct", "processes")) for _, _, entry in rows if entry["running"]))
    report["backups_free_bytes"] = observe("backup_filesystem", lambda: shutil.disk_usage(BACKUPS).free)
    report["containers"] = {name: [entry for _, service, entry in rows if service == name]
                            for name in sorted({service for _, service, _ in rows})}
    report["runtime_logs"] = runtime_log_counts(rows, observe)
    sampler = observe("periodic_monitor", sampler_state)
    report["periodic_sampler"] = sampler
    if sampler is not None:
        check("periodic_monitor", sampler["state"] == "RECENT_COMPLETION")

    def sole_service(name):
        matches = [cid for cid, service, entry in rows if service == name and entry["running"]]
        return matches[0] if len(matches) == 1 else None

    owner, postgres = sole_service("bot-trading"), sole_service("postgres")
    health = observe("runtime", lambda: runtime_health(owner)) if owner else None
    report["runtime"] = health
    if health is not None:
        age = health["lease_heartbeat_age_seconds"]
        check("runtime", health["state"] == "HEALTHY" and health["role"] == "trading"
              and health["revision"] == expected and health["lease_owned"] is True and age is not None and age <= 90
              and health["runner_alive"] is True and health["cati_task_alive"] is True
              and bool(health["cycles_completed"])
              and health.get("broker_cycle_integrity") in (None, "HEALTHY"))
        check("live_entries_closed", health["live_system_gate"] is False and health["live_config_enabled"] is False)
        check("market_data", health["market_data"] == "COLLECTING")
        count, synced = health.get("discovered_accounts"), health.get("synced_accounts")
        if count is None or synced is None or health["account_reconciliation"] is None:
            flags["reconciliation"] = "UNAVAILABLE"
        else:
            check("reconciliation", count == synced and (
                health["account_reconciliation"] == ("SYNCED" if count else "NO_ACCOUNTS")))
    else:
        flags["runtime"] = "UNAVAILABLE"
        flags["live_entries_closed"] = "UNAVAILABLE"

    legacy = observe("runtime_database", lambda: read_json(docker("exec", owner, "python", "-I", "-c",
                                                                 RUNTIME_DB, timeout=12))) if owner else None
    platform = observe("postgresql", lambda: read_json(docker("exec", postgres, "psql", "-XAtwq", "-v",
                    "ON_ERROR_STOP=1", "-U", "cosmicforge", "-d", "cosmicforge", "-c", PLATFORM_DB))) if postgres else None
    if legacy is not None:
        expected_migrations = legacy.get("expected_migrations")
        groups = nested(legacy, "broker_aggregates")
        broker_counts = {venue: {k: v for k, v in counters(nested(groups, venue), BROKER_COUNTS).items()
                                 if v is not None} for venue in VENUES if venue in groups}
        risk = counters(nested(legacy, "metrics"), RUNTIME_COUNTS)
        integrity = boolean(legacy.get("sqlite_quick_check"))
        integrity_state = choice(legacy.get("sqlite_quick_check_state"), {"VERIFIED", "INTEGRITY_REVIEW",
                                 "BUDGET_INTERRUPTED", "LOCK_UNAVAILABLE", "IO_UNAVAILABLE"})
        report["runtime_database"] = {"sqlite_quick_check": integrity, "sqlite_quick_check_state": integrity_state,
                                      "broker_aggregates": broker_counts, "metrics": risk}
        if integrity is None:
            flags["runtime_database"] = "UNAVAILABLE"
        else:
            check("runtime_database", integrity is True)
        check("protection_and_lineage", risk["protection_uncertain"] == 0
              and risk["unresolved_submissions"] == 0
              and all(entry.get("unmanaged_accounts", 0) == 0 for entry in broker_counts.values()))
    else:
        expected_migrations = None
        flags["runtime_database"] = "UNAVAILABLE"
    if platform is not None:
        applied = platform.get("migrations")
        if not (isinstance(applied, list) and all(isinstance(item, list) and len(item) == 2
                and digits(item[0]) is not None and isinstance(item[1], str)
                and re.fullmatch(r"[a-f0-9]{64}", item[1]) for item in applied)):
            applied = None
        platform = counters(platform, PLATFORM_COUNTS)
        platform["migration_count"] = len(applied) if isinstance(applied, list) else None
        platform["migration_version"] = max((item[0] for item in applied), default=None) if applied else None
        platform["migration_checksums_match"] = applied == expected_migrations if expected_migrations and applied else None
        check("postgresql", platform["migration_checksums_match"] is True and platform["invalid_indexes"] == 0
              and platform["open_unvalidated_constraints"] == 0)
        report["postgresql"] = platform
    else:
        flags["postgresql"] = "UNAVAILABLE"

    current = observe("stable_observation_window", lambda: revision(private_file(state / "current_tag", 200).strip()))
    final_inventory = observe("stable_observation_window", containers)
    end_lock = deployment_lock(state)
    stable_lock = start_lock == end_lock and (
        (start_lock is None and supervised_revision is None)
        or (start_lock is not None and supervised_revision is not None and expected == supervised_revision
            and deploy.get("accepted_revision") is True)
    )
    if "stable_observation_window" not in flags:
        check("stable_observation_window", bool(expected) and current == expected and inventory is not None
              and {(cid, state["running"]) for cid, _, state in rows} ==
              {(cid, state["running"]) for cid, _, state in final_inventory} and stable_lock)
    report["collection_seconds"] = max(0, round(time.time()) - observed_at)
    return report


def publish(report, *, output=MONITOR_ROOT):
    payload = (json.dumps(report, sort_keys=True, allow_nan=False) + "\n").encode()
    if len(payload) > 96 * 1024:
        raise ValueError("Oversized production snapshot")
    day = datetime.fromtimestamp(report["observed_at_unix"], timezone.utc).date().isoformat()
    history = output / "history"
    lock_fd = os.open(history / ".write-lock", os.O_CREAT | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
    with os.fdopen(lock_fd, "wb") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        write_report(payload, day, history, output / "publication")


def write_report(payload, day, history, publication):
    path = history / f"{day}.jsonl"
    fd = os.open(path, os.O_APPEND | os.O_CREAT | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "ab") as stream:
        stream.write(payload)
    for older in history.iterdir():
        if re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}\.jsonl", older.name):
            if time.time() - older.lstat().st_mtime > 90 * 86400:
                older.unlink()

    fd, name = tempfile.mkstemp(prefix=".snapshot-", dir=publication)
    try:
        with os.fdopen(fd, "wb") as stream:
            os.fchmod(stream.fileno(), 0o640)
            stream.write(payload)
        os.replace(name, publication / "latest.json")
    finally:
        Path(name).unlink(missing_ok=True)


def wait_for_release_unlock(*, state=STATE, timeout=30):
    """The signed release requests a sample while its supervisor still owns the lock."""
    deadline = time.monotonic() + timeout
    while deployment_lock(state) is not None:
        if time.monotonic() >= deadline:
            raise TimeoutError("Release stability check timed out")
        time.sleep(1)


def main(argv):
    requested_revision = None
    state, output = STATE, MONITOR_ROOT
    if argv in (["--publish"], ["--publish-systemd"]):
        if argv == ["--publish-systemd"]:
            state, output = MONITOR_RUNTIME / "state", MONITOR_RUNTIME
        try:
            wait_for_release_unlock(state=state)
        except FAILURES:
            print("Production observation could not wait for the release lock", file=sys.stderr)
            return 30
    elif len(argv) == 2 and argv[0] == "--supervised-revision" and revision(argv[1]):
        if os.geteuid() != 0 or os.environ.get("DEPLOY_LOCK_HELD") != str(STATE / "lock"):
            return 2
        requested_revision = argv[1]
    else:
        print("Production observation invocation rejected", file=sys.stderr)
        return 2
    try:
        report = snapshot(supervised_revision=requested_revision, state=state)
        if requested_revision and report["checks"].get("stable_observation_window") != "PASS":
            raise ValueError("Supervised release observation was not stable")
    except FAILURES:
        print("Production observation could not be collected", file=sys.stderr)
        return 31
    try:
        publish(report, output=output)
    except FAILURES:
        print("Production observation could not be published", file=sys.stderr)
        return 32
    print("Sanitized production observation published")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
