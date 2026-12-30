#!/usr/bin/env python3
"""Release gate of the staging deploy (Section H, Step 5.6). Standard library only; runs on the deploy host.

    curl ... /health?ready=1 | python3 release_gate.py --http-status 200 [--emergency-status 401]
                                                       [--require-supervised]

Deploy, rollback and restore probe the trading process directly. A supervised VPS
release requires the exact revision and activation profile, a fresh lease and
successful scheduler cycle, production storage, market-data collection, and an
authenticated emergency route. Broker evidence is reported alongside this
verdict. Each account's execution boundary independently enforces eligibility,
reconciliation, ownership, authorization and risk.
"""
from __future__ import annotations

import argparse
import json
import sys
from typing import Any, Dict, Optional

READY, READY_UNSUPERVISED, NOT_READY, DEGRADED, UNSAFE = (
    "READY", "READY_UNSUPERVISED", "NOT_READY", "DEGRADED", "UNSAFE")
EXIT = {READY: 0, READY_UNSUPERVISED: 0, NOT_READY: 10, DEGRADED: 11, UNSAFE: 12}
#: An emergency route that exists answers an unauthenticated read with 401/403 (or 200 behind a dev bypass);
#: 404 means the router is not mounted, 409 that this is an API replica, 5xx that it is broken.
EMERGENCY_SERVED = (200, 401, 403)


def _verdict(verdict: str, reason: str, **detail: Any) -> Dict[str, Any]:
    return {"verdict": verdict, "reason": reason, **detail}


def _object(value: Any) -> dict:
    return value if isinstance(value, dict) else {}


def _in_range(value: Any, minimum: float, maximum: float) -> bool:
    return type(value) in (int, float) and minimum <= value <= maximum


def _vps_integrity_fault(body: dict, runtime: dict, config: dict, *, sealed: bool) -> Optional[str]:
    lease = _object(runtime.get("lease"))
    if lease.get("held_by_this_process") is not True or not _in_range(lease.get("heartbeat_age_seconds"), 0, 90):
        return "RUNTIME_LEASE_UNVERIFIED"
    scheduler = _object(runtime.get("scheduler"))
    cycles = scheduler.get("cycles_completed")
    if (scheduler.get("runner_loop_alive") is not True or body.get("cati_production_running") is not True
            or type(cycles) is not int or cycles < 1
            or not _in_range(scheduler.get("last_cycle_completed_age_seconds"), 0, 300)):
        return "RUNTIME_CYCLE_UNVERIFIED"
    # Retained releases predate this field. Their supervisor, cycle age and
    # storage evidence are still required when rolling back.
    integrity = scheduler.get("broker_cycle_integrity")
    if "broker_cycle_integrity" in scheduler and integrity != "HEALTHY":
        return "BROKER_CYCLE_INTEGRITY_UNVERIFIED"
    if config.get("DATABASE ROLE") != "PRODUCTION":
        return "PRODUCTION_DATABASE_UNVERIFIED"
    free = _object(runtime.get("database")).get("disk_free_bytes")
    if type(free) is not int or free < 5 * 1024**3:
        return "PRODUCTION_DATABASE_DISK_UNVERIFIED"
    if body.get("market_data_status") != "COLLECTING":
        return "MARKET_DATA_UNVERIFIED"
    trading = _object(body.get("trading"))
    decision = trading.get("latest_decision")
    if sealed and "latest_decision" in trading and decision is None:
        return None  # The sealed platform can wait for its first hourly decision.
    if not _in_range(_object(decision).get("age_seconds"), 0, 7800):
        return "CATI_DECISION_UNVERIFIED"
    return None


def evaluate(http_status: Optional[int], body: Any, *, emergency_status: Optional[int] = None,
             require_supervised: bool = False, expect_role: str = "trading",
             lease_optional: bool = False, acceptance: bool = False, require_demo: bool = False,
             require_live: bool = False, require_capable: bool = False,
             require_attested_build: bool = False, expect_revision: Optional[str] = None) -> Dict[str, Any]:
    """Evaluate platform readiness and report observed account reconciliation."""
    if not http_status:
        return _verdict(NOT_READY, "NO_ANSWER")
    if not isinstance(body, dict):
        return _verdict(NOT_READY, f"HTTP_{http_status}" if http_status != 200 else "BODY_UNREADABLE",
                        http_status=http_status)
    profile = "SEALED" if acceptance else "BOTH" if require_live else "CAPABLE" if require_capable else (
        "DEMO" if require_demo else None)
    if body.get("live_system_gate") is True and not require_live:
        reason = "LIVE_ORDER_GATE_OPEN_ON_STAGING" if profile is None else f"{profile}_PROFILE_UNVERIFIED"
        return _verdict(UNSAFE, reason, http_status=http_status)
    if http_status != 200:
        return _verdict(NOT_READY, f"HTTP_{http_status}", http_status=http_status,
                        runtime_state=_object(body.get("runtime")).get("state"))
    config = _object(body.get("production_configuration"))
    if profile:
        if (body.get("demo_system_gate") is not (not acceptance)
                or body.get("live_system_gate") is not require_live
                or body.get("broker_mutations_disabled") is not acceptance):
            return _verdict(UNSAFE, f"{profile}_PROFILE_UNVERIFIED", http_status=http_status)
    if (require_attested_build or profile in {"CAPABLE", "BOTH"}) and config.get("LIVE BUILD") != "LIVE_BUILD_CAPABLE":
        return _verdict(UNSAFE, "LIVE_BUILD_UNVERIFIED", http_status=http_status)
    role = body.get("process_role")
    if role != expect_role:
        return _verdict(NOT_READY, f"PROCESS_ROLE_{str(role).upper()}", http_status=http_status)
    runtime = body.get("runtime")
    state = _object(runtime).get("state")
    if expect_revision and body.get("runtime_revision") != expect_revision:
        return _verdict(NOT_READY, "RUNTIME_REVISION_MISMATCH", http_status=http_status)
    if profile and emergency_status is None:
        return _verdict(NOT_READY, "EMERGENCY_STATUS_UNVERIFIED", http_status=http_status)
    if profile and emergency_status == 200:
        return _verdict(UNSAFE, "EMERGENCY_STATUS_WITHOUT_AUTH", http_status=http_status)
    if emergency_status is not None and emergency_status not in EMERGENCY_SERVED:
        return _verdict(NOT_READY, f"EMERGENCY_ROUTES_NOT_SERVED_HTTP_{emergency_status}", http_status=http_status)
    if not isinstance(runtime, dict):
        if require_supervised or profile:
            return _verdict(NOT_READY, "RUNTIME_UNSUPERVISED", http_status=http_status)
        return _verdict(READY_UNSUPERVISED, "NON_PRODUCTION_PROFILE_NO_SUPERVISOR_NO_BROKER_RECONCILIATION",
                        http_status=http_status)
    if state != "HEALTHY" or runtime.get("faults"):
        return _verdict(NOT_READY, f"RUNTIME_{state}" if state != "HEALTHY" else "RUNTIME_INTEGRITY_FAULT",
                        http_status=http_status, faults=runtime.get("faults"))
    if not lease_optional and _object(body.get("components")).get("runtime_owns_lease") is not True:
        return _verdict(NOT_READY, "RUNTIME_LEASE_NOT_HELD", http_status=http_status)
    if profile:
        if fault := _vps_integrity_fault(body, runtime, config, sealed=acceptance):
            return _verdict(NOT_READY, fault, http_status=http_status)

    accounts, synced = body.get("discovered_accounts"), body.get("synced_accounts")
    counts_verified = (type(accounts) is int and type(synced) is int and 0 <= synced <= accounts)
    if profile and not counts_verified:
        return _verdict(NOT_READY, "ACCOUNT_COUNTS_UNVERIFIED", http_status=http_status)
    # This aggregate is informational. A strategy-owned account can be
    # reconciled yet lack consent or have another account-scoped entry block.
    owner_reconciliation = body.get("reconciliation_health")
    observations = {"discovered_accounts": accounts, "synced_accounts": synced,
                    "account_reconciliation": body.get("broker_account_reconciliation_health"),
                    "strategy_owner_reconciliation": owner_reconciliation,
                    "blocked_accounts": body.get("blocked_accounts")} if counts_verified else {}
    return _verdict(READY, "SUPERVISED_PLATFORM_READY", http_status=http_status, **observations)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--http-status", type=int, default=0, help="HTTP status of /health?ready=1 (0: no answer)")
    ap.add_argument("--emergency-status", type=int, default=None,
                    help="HTTP status of an unauthenticated GET of the emergency status route (omit: not probed)")
    ap.add_argument("--require-supervised", action="store_true",
                    help="refuse a release whose trading runtime is not supervised (production-profile staging)")
    ap.add_argument("--expect-role", default="trading")
    ap.add_argument("--lease-optional", action="store_true",
                    help="multi-worker topology: the runtime-owner lease is held by ONE of the trading processes")
    profile = ap.add_mutually_exclusive_group()
    profile.add_argument("--acceptance", action="store_true", help="require explicit evidence of closed order gates")
    profile.add_argument("--require-demo", action="store_true", help="require DEMO open, LIVE closed, supervised runtime")
    profile.add_argument("--require-capable", action="store_true", help="require DEMO open and attested LIVE recovery with entries closed")
    profile.add_argument("--require-live", action="store_true", help="production only: require both switches and attested live build")
    ap.add_argument("--require-attested-build", action="store_true", help="verify the signed build independently of submission switches")
    ap.add_argument("--expect-revision", help="require the exact tested Git revision")
    a = ap.parse_args(argv)
    raw = sys.stdin.read()
    try:
        body = json.loads(raw) if raw.strip() else None
    except ValueError:
        body = None
    result = evaluate(a.http_status, body, emergency_status=a.emergency_status,
                      require_supervised=a.require_supervised, expect_role=a.expect_role,
                      lease_optional=a.lease_optional, acceptance=a.acceptance, require_demo=a.require_demo, require_live=a.require_live,
                      require_capable=a.require_capable, require_attested_build=a.require_attested_build,
                      expect_revision=a.expect_revision)
    print(json.dumps(result, sort_keys=True))
    return EXIT[result["verdict"]]


if __name__ == "__main__":
    sys.exit(main())
