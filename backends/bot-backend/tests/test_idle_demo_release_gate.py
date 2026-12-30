"""Deployment readiness and trading readiness must remain independent."""
import importlib.util
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]
spec = importlib.util.spec_from_file_location("release_gate", ROOT / "deploy/staging/release_gate.py")
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)


def health():
    return {
        "status": "degraded",
        "process_role": "trading", "runtime_revision": "candidate",
        "runtime": {"state": "HEALTHY", "lease": {"held_by_this_process": True,
                    "heartbeat_age_seconds": 1}, "scheduler": {"cycles_completed": 1,
                    "broker_cycle_integrity": "HEALTHY", "last_cycle_completed_age_seconds": 15,
                    "runner_loop_alive": True}, "database": {"disk_free_bytes": 100 * 1024**3}},
        "components": {"runtime_owns_lease": True}, "cati_production_running": True,
        "production_configuration": {"DATABASE ROLE": "PRODUCTION"},
        "discovered_accounts": 1, "synced_accounts": 1,
        "reconciliation_health": "NOT_SYNCED", "broker_account_reconciliation_health": "SYNCED",
        "risk_engine_health": "AWAITING_ACCOUNT_RISK", "blocked_accounts": 1,
        "market_data_status": "COLLECTING", "trading": {"broker_sync_max_age_seconds": 10,
                    "latest_decision": {"age_seconds": 10}},
        "demo_system_gate": False, "live_system_gate": False, "broker_mutations_disabled": True,
    }


PROFILES = {
    "SEALED": ("acceptance", False, False, True, False),
    "DEMO": ("require_demo", True, False, False, False),
    "CAPABLE": ("require_capable", True, False, False, True),
    "BOTH": ("require_live", True, True, False, True),
}


def profiled_health(profile):
    _, demo, live, locked, attested = PROFILES[profile]
    body = {**health(), "demo_system_gate": demo, "live_system_gate": live, "broker_mutations_disabled": locked}
    if attested:
        body["production_configuration"]["LIVE BUILD"] = "LIVE_BUILD_CAPABLE"
    return body


def verdict(profile, body, emergency=401):
    return gate.evaluate(200, body, emergency_status=emergency, expect_revision="candidate",
                         **{PROFILES[profile][0]: True})


@pytest.mark.parametrize("profile", PROFILES)
@pytest.mark.parametrize("account_state", [
    {"discovered_accounts": 0, "synced_accounts": 0, "broker_account_reconciliation_health": "NO_ACCOUNTS"},
    {},  # CAPABLE incident: connected DEMO, flat read-only and no ownership or consent
    {"demo_accounts": 0, "live_accounts": 1},  # idle LIVE account
    {"reconciliation_health": "SYNCED", "risk_engine_health": "HEALTHY", "blocked_accounts": 0},
    {"discovered_accounts": 4, "synced_accounts": 2, "broker_account_reconciliation_health": "NOT_SYNCED",
     "blocked_accounts": 3},
    {"synced_accounts": 0, "broker_account_reconciliation_health": "NOT_SYNCED"},
])
def test_account_states_do_not_decide_platform_readiness(profile, account_state):
    body = {**profiled_health(profile), **account_state}
    result = verdict(profile, body)
    assert result["verdict"] == gate.READY
    assert result["account_reconciliation"] == body["broker_account_reconciliation_health"]
    assert result["strategy_owner_reconciliation"] == body["reconciliation_health"]


@pytest.mark.parametrize("profile", PROFILES)
def test_all_profiles_verify_gates_emergency_auth_and_revision(profile):
    body = profiled_health(profile)
    for field in ("demo_system_gate", "live_system_gate", "broker_mutations_disabled"):
        assert verdict(profile, {**body, field: not body[field]})["verdict"] == gate.UNSAFE
        assert verdict(profile, {**body, field: None})["verdict"] == gate.UNSAFE
    if profile in ("CAPABLE", "BOTH"):
        body["production_configuration"]["LIVE BUILD"] = "LIVE_BUILD_NOT_CAPABLE"
        assert verdict(profile, body)["verdict"] == gate.UNSAFE
        body = profiled_health(profile)
    assert verdict(profile, body, emergency=200)["verdict"] == gate.UNSAFE
    for status in (None, 404, 409, 500):
        assert verdict(profile, body, emergency=status)["verdict"] == gate.NOT_READY
    assert verdict(profile, {**body, "runtime_revision": "wrong"})["verdict"] == gate.NOT_READY


@pytest.mark.parametrize(("path", "value", "reason"), [
    (("runtime", "state"), "FAILING", "RUNTIME_FAILING"),
    (("runtime", "faults"), ["OWNERSHIP_LOST"], "RUNTIME_INTEGRITY_FAULT"),
    (("components", "runtime_owns_lease"), False, "RUNTIME_LEASE_NOT_HELD"),
    (("runtime", "lease", "heartbeat_age_seconds"), 91, "RUNTIME_LEASE_UNVERIFIED"),
    (("runtime", "scheduler", "cycles_completed"), 0, "RUNTIME_CYCLE_UNVERIFIED"),
    (("runtime", "scheduler", "last_cycle_completed_age_seconds"), 301, "RUNTIME_CYCLE_UNVERIFIED"),
    (("runtime", "scheduler", "broker_cycle_integrity"), "FAILED", "BROKER_CYCLE_INTEGRITY_UNVERIFIED"),
    (("production_configuration", "DATABASE ROLE"), "TEST", "PRODUCTION_DATABASE_UNVERIFIED"),
    (("runtime", "database", "disk_free_bytes"), 1024, "PRODUCTION_DATABASE_DISK_UNVERIFIED"),
    (("market_data_status",), "STALE", "MARKET_DATA_UNVERIFIED"),
    (("trading", "latest_decision"), {}, "CATI_DECISION_UNVERIFIED"),
    (("synced_accounts",), 2, "ACCOUNT_COUNTS_UNVERIFIED"),
])
def test_systemic_faults_still_block_release(path, value, reason):
    body = profiled_health("CAPABLE")
    target = body
    for field in path[:-1]:
        target = target[field]
    target[path[-1]] = value
    result = verdict("CAPABLE", body)
    assert (result["verdict"], result["reason"]) == (gate.NOT_READY, reason)


def test_sealed_allows_startup_before_first_decision_and_retained_images():
    body = profiled_health("SEALED")
    body["trading"]["latest_decision"] = None
    del body["runtime"]["scheduler"]["broker_cycle_integrity"]
    assert verdict("SEALED", body)["verdict"] == gate.READY
    body["trading"].clear()
    assert verdict("SEALED", body)["verdict"] == gate.NOT_READY


def test_attested_sealed_build_is_independent_of_order_submission():
    body = profiled_health("SEALED")
    result = gate.evaluate(200, body, emergency_status=401, acceptance=True, require_attested_build=True)
    assert result["verdict"] == gate.UNSAFE
    body["production_configuration"]["LIVE BUILD"] = "LIVE_BUILD_CAPABLE"
    result = gate.evaluate(200, body, emergency_status=401, acceptance=True, require_attested_build=True)
    assert result["verdict"] == gate.READY
