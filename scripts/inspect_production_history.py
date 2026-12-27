#!/usr/bin/env python3
"""Read only an explicitly authorized production-diagnostics history directory.

Report bounded operational observation coverage; never read runtime databases,
strategy data, credentials, or research holdouts. No production access is
established by this program, and no alert, setting or file is changed.
"""
import argparse
from collections import Counter
from datetime import datetime, timedelta, timezone
import json
import math
import os
from pathlib import Path
import re
import stat

SCHEMA = "cftradex.production-diagnostics/1"
SOURCES = ("PERIODIC_SERVICE", "SUPERVISED_RELEASE")
CHECKS = ("accepted_revision", "containers", "container_revisions", "runtime",
          "live_entries_closed", "postgresql", "runtime_database",
          "stable_observation_window", "protection_and_lineage", "market_data",
          "reconciliation", "rollback_inputs", "rollback_images",
          "platform_backup_header", "resources", "periodic_monitor")
REQUIRED = CHECKS[:9]
STATUSES = ("PASS", "REVIEW", "UNAVAILABLE")
PG_COUNTERS = ("deadlocks_total", "blocks_read_total", "blocks_hit_total",
               "commits_total", "rollbacks_total")
SERVICES = ("postgres", "bot-trading", "bot-api", "user-backend", "admin-backend",
            "ops-tick", "healthcheck")
LOG_SERVICES = ("bot-trading", "ops-tick", "user-backend", "admin-backend", "healthcheck")
BACKUP_STATES = ("HEADER_VERIFIED", "INVALID_HEADER", "NO_REGULAR_ARCHIVE", "UNTRUSTED_ARCHIVE",
                 "READ_DENIED", "PATH_MISSING", "IO_UNAVAILABLE")
BACKUP_DENIED_STAGES = ("DIRECTORY_ENUMERATION", "ENTRY_METADATA", "ARCHIVE_OPEN",
                        "ARCHIVE_METADATA", "HEADER_READ")
SQLITE_STATES = ("VERIFIED", "INTEGRITY_REVIEW", "BUDGET_INTERRUPTED", "LOCK_UNAVAILABLE",
                 "IO_UNAVAILABLE")
MAX_LINE = 96 * 1024  # collector payload limit
MAX_ROWS_PER_DAY = 512  # 288 scheduled samples/day plus supervised samples
GAP_SECONDS = 600  # coverage-reporting tolerance, not a trading/acceptance threshold


def mapping(value):
    return value if isinstance(value, dict) else {}


def counter(value):
    return value if type(value) is int and value >= 0 else None


def number(value):
    return value if type(value) in (float, int) and math.isfinite(value) and value >= 0 else None


def bounded(value, choices):
    return value if isinstance(value, str) and value in choices else "UNAVAILABLE"


def gate_state(value):
    return "OPEN" if value is True else "CLOSED" if value is False else "UNAVAILABLE"


def log_indicator(logs, containers, key):
    values = []
    for name in LOG_SERVICES:
        log = mapping(logs.get(name))
        value = counter(log.get(key))
        if value is not None and value > 0:
            return True
        inventory = containers.get(name)
        valid_inventory = (isinstance(inventory, list) and 1 <= len(inventory) <= 24
                           and all(mapping(row).get("running") is True for row in inventory))
        complete = False
        if valid_inventory:
            if "sampled_containers" not in log and "inventory_containers" not in log:
                # The earlier producer stored the last log per service. A
                # multi-container zero cannot prove that the others were zero.
                complete = len(inventory) == 1
            else:
                complete = (counter(log.get("sampled_containers")) == len(inventory)
                            and counter(log.get("inventory_containers")) == len(inventory))
        values.append(value if complete else None)
    return False if all(value == 0 for value in values) else None


def utc(stamp):
    return datetime.fromtimestamp(stamp, timezone.utc).isoformat()


def project(raw, day):
    if not isinstance(raw, dict) or raw.get("schema") != SCHEMA:
        raise ValueError("Invalid snapshot schema")
    stamp = raw.get("observed_at_unix")
    if type(stamp) is not int or not 0 <= stamp <= 253402300799:
        raise ValueError("Invalid observation timestamp")
    if datetime.fromtimestamp(stamp, timezone.utc).date() != day:
        raise ValueError("Observation date mismatch")
    deployment = mapping(raw.get("deployment"))
    revision = deployment.get("revision")
    if not isinstance(revision, str) or not re.fullmatch(r"[a-f0-9]{40}", revision):
        revision = None
    source = raw.get("source")
    source = bounded(source, SOURCES)
    verdict = mapping(raw.get("checks"))
    checks = {name: bounded(verdict.get(name), STATUSES) for name in CHECKS}
    runtime = mapping(raw.get("runtime"))
    pg = mapping(raw.get("postgresql"))
    containers = mapping(raw.get("containers"))
    restarts = {}
    for service in SERVICES:
        entries = containers.get(service)
        if isinstance(entries, list) and 1 <= len(entries) <= 24:
            values = [counter(mapping(entry).get("restarts")) for entry in entries]
            if all(value is not None for value in values):
                # Sampler stores no container IDs. A lower total is a possible
                # replacement/reset, and a higher total is only an indication.
                restarts[service] = sum(values)
    logs = mapping(raw.get("runtime_logs"))
    backoff = log_indicator(logs, containers, "rate_limit_lines")
    market_data = bounded(runtime.get("market_data"), ("COLLECTING", "STALE", "RATE_LIMIT_BACKOFF"))
    # A positive observation remains evidence even when another service's log
    # is unavailable. An absent log or unknown runtime status never proves zero.
    if market_data == "RATE_LIMIT_BACKOFF":
        backoff = True
    elif backoff is False and market_data == "UNAVAILABLE":
        backoff = None
    protection = log_indicator(logs, containers, "protection_review_lines")
    backup_state = bounded(deployment.get("platform_backup_header_state"), BACKUP_STATES)
    backup_stage = (bounded(deployment.get("platform_backup_read_denied_stage"), BACKUP_DENIED_STAGES)
                    if backup_state == "READ_DENIED" else "UNAVAILABLE")
    sqlite_state = bounded(mapping(raw.get("runtime_database")).get("sqlite_quick_check_state"), SQLITE_STATES)
    return {"stamp": stamp, "revision": revision, "source": source, "checks": checks,
            "uptime": number(runtime.get("uptime_seconds")),
            "cycles": counter(runtime.get("cycles_completed")),
            "pg": {key: counter(pg.get(key)) for key in PG_COUNTERS},
            "restarts": restarts, "critical_alerts": counter(pg.get("open_critical_alerts")),
            "backoff": backoff, "protection_review": protection,
            "backup_state": backup_state, "backup_stage": backup_stage,
            "demo_configured": gate_state(runtime.get("demo_config_enabled")),
            "demo_effective": gate_state(runtime.get("demo_system_gate")),
            "sqlite_state": sqlite_state}


def read_history(directory, start, end):
    """Read only fixed UTC day files with no symlink following or writes.

    A changing or partial file is reported, not silently counted as complete.
    The input may be an isolated authorized copy; this does not authenticate it.
    """
    rows, issues = [], Counter()
    day = datetime.fromtimestamp(start, timezone.utc).date()
    last = datetime.fromtimestamp(end, timezone.utc).date()
    dfd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        while day <= last:
            day_rows = []
            try:
                fd = os.open(day.isoformat() + ".jsonl",
                             os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=dfd)
                with os.fdopen(fd, "rb") as stream:
                    before = os.fstat(stream.fileno())
                    if not stat.S_ISREG(before.st_mode) or before.st_size > MAX_ROWS_PER_DAY * MAX_LINE:
                        issues["UNSAFE_OR_OVERSIZED_DAY"] += 1
                    else:
                        for index in range(MAX_ROWS_PER_DAY + 1):
                            line = stream.readline(MAX_LINE + 1)
                            if not line:
                                break
                            if index == MAX_ROWS_PER_DAY or len(line) > MAX_LINE:
                                issues["DAY_ROW_OR_LINE_LIMIT"] += 1
                                break
                            if not line.endswith(b"\n"):
                                issues["PARTIAL_LINE"] += 1
                                break
                            try:
                                row = project(json.loads(line), day)
                            except (ValueError, TypeError, UnicodeError, OverflowError, RecursionError):
                                issues["INVALID_RECORD"] += 1
                                continue
                            if start <= row["stamp"] <= end:
                                day_rows.append(row)
                        after = os.fstat(stream.fileno())
                        if (before.st_size, before.st_mtime_ns) != (after.st_size, after.st_mtime_ns):
                            issues["DAY_CHANGED_DURING_READ"] += 1
                        else:
                            rows.extend(day_rows)
            except FileNotFoundError:
                issues["MISSING_DAY"] += 1
            except OSError:
                issues["UNREADABLE_DAY"] += 1
            day += timedelta(days=1)
    finally:
        os.close(dfd)
    return rows, dict(sorted(issues.items()))


def summarize(rows, start, end):
    by_key, conflicting, repeats = {}, set(), 0
    for row in rows:
        if not start <= row["stamp"] <= end:
            continue
        key = (row["stamp"], row["source"], row["revision"])
        if key in by_key:
            repeats += 1
            if row != by_key[key]:
                conflicting.add(key)
        else:
            by_key[key] = row
    periodic = [row for key, row in by_key.items() if row["source"] == "PERIODIC_SERVICE"
                and key not in conflicting]
    # Distinct revisions at the same instant are ambiguous, not two samples.
    stamp_counts = Counter(row["stamp"] for row in periodic)
    ambiguous = {stamp for stamp, count in stamp_counts.items() if count > 1}
    ambiguous.update(key[0] for key in conflicting if key[1] == "PERIODIC_SERVICE")
    periodic = sorted([row for row in periodic if row["stamp"] not in ambiguous],
                      key=lambda row: row["stamp"])
    eligible = [row for row in periodic if row["revision"] is not None
                and row["checks"]["stable_observation_window"] == "PASS"
                and row["checks"]["accepted_revision"] == "PASS"]
    stamps = [row["stamp"] for row in eligible]
    boundaries = [start, *stamps, end]
    gaps = [{"from": utc(a), "to": utc(b), "seconds": b-a}
            for a, b in zip(boundaries, boundaries[1:]) if b-a > GAP_SECONDS]
    transitions = Counter()
    for prev, current in zip(eligible, eligible[1:]):
        if current["revision"] != prev["revision"]:
            transitions["revision_changes"] += 1
        if current["stamp"] - prev["stamp"] > GAP_SECONDS:
            transitions["across_gap"] += 1
        if prev["uptime"] is not None and current["uptime"] is not None and current["uptime"] < prev["uptime"]:
            transitions["runtime_uptime_decreased"] += 1
        if prev["cycles"] is not None and current["cycles"] is not None and current["cycles"] < prev["cycles"]:
            transitions["scheduler_counter_decreased"] += 1
        for key in PG_COUNTERS:
            a, b = prev["pg"][key], current["pg"][key]
            if a is not None and b is not None and b < a:
                transitions["postgres_counter_decrease_" + key] += 1
        for service in SERVICES:
            if service in prev["restarts"] and service in current["restarts"]:
                if current["restarts"][service] != prev["restarts"][service]:
                    transitions["container_restart_total_changed_" + service] += 1
    counts = {name: dict(Counter(row["checks"][name] for row in periodic)) for name in CHECKS}
    return {"start": utc(start), "end": utc(end), "source_counts": dict(Counter(
                row["source"] for row in by_key.values())),
            "duplicate_records": repeats, "conflicting_keys": len(conflicting),
            "ambiguous_periodic_timestamps": len(ambiguous),
            "periodic_timestamps": len(periodic), "stable_accepted_periodic_timestamps": len(eligible),
            "first_stable_periodic": utc(stamps[0]) if stamps else None,
            "last_stable_periodic": utc(stamps[-1]) if stamps else None,
            "all_required_pass_periodic": sum(all(row["checks"][name] == "PASS" for name in REQUIRED)
                                              for row in eligible),
            "check_status_counts": counts, "visible_gaps": gaps,
            "transition_indicators": dict(sorted(transitions.items())),
            "rate_backoff_observation_count": sum(row["backoff"] is True for row in periodic),
            "rate_backoff_observation_unavailable": sum(row["backoff"] is None for row in periodic),
            "protection_review_observation_count": sum(row["protection_review"] is True for row in periodic),
            "protection_review_observation_unavailable": sum(row["protection_review"] is None for row in periodic),
            "backup_header_state_counts": dict(Counter(row["backup_state"] for row in periodic)),
            "backup_read_denied_stage_counts": dict(Counter(row["backup_stage"] for row in periodic
                                                              if row["backup_state"] == "READ_DENIED")),
            "demo_configured_counts": dict(Counter(row["demo_configured"] for row in periodic)),
            "demo_effective_counts": dict(Counter(row["demo_effective"] for row in periodic)),
            "sqlite_integrity_state_counts": dict(Counter(row["sqlite_state"] for row in periodic)),
            "observations_with_open_critical_alerts": sum((row["critical_alerts"] or 0) > 0 for row in periodic),
            "critical_alert_count_unavailable": sum(row["critical_alerts"] is None for row in periodic),
            "acceptance": "NOT_CERTIFIED"}


def audit(directory, end):
    rows, issues = read_history(directory, end - 28*86400, end)
    return {"as_of": utc(end), "input_type": "EXPLICIT_HISTORY_DIRECTORY",
            "read_issues_28d": issues, "coverage_gap_reporting_seconds": GAP_SECONDS,
            "windows": {str(days): summarize(rows, end-days*86400, end) for days in (7, 28)},
            "limitations": [
                "Host snapshots and observed gaps are not continuous strategy or service-completion evidence.",
                "Transitions are indicators only; container identities and causal restart evidence are absent.",
                "Overlapping log windows are counted as observations, never unique incidents.",
                "Authenticity, shadow decisions, reconciliation, incident resolution and daily closes require separate evidence.",
                "No alert was cleared, strategy evaluated, trading action submitted or certification granted."]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--history", required=True, type=Path, help="Explicit authorized diagnostics-history directory")
    parser.add_argument("--as-of", help="UTC ISO timestamp (defaults to current UTC)")
    args = parser.parse_args()
    try:
        now = datetime.now(timezone.utc)
        end = datetime.fromisoformat(args.as_of.replace("Z", "+00:00")) if args.as_of else now
        if end.utcoffset() != timedelta(0) or end > now or end.timestamp() < 28*86400:
            raise ValueError("Invalid UTC audit timestamp")
        result = audit(args.history, int(end.timestamp()))
    except (OSError, ValueError, OverflowError):
        parser.exit(2, "History audit unavailable: check explicit authorized input and UTC date.\n")
    print(json.dumps(result, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
