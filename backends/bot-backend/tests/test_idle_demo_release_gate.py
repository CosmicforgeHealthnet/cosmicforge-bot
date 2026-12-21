"""Infrastructure acceptance must not certify or trade an unconfigured account."""
import importlib.util
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]


def load_module(name, relative):
    spec = importlib.util.spec_from_file_location(name, ROOT / relative)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


gate = load_module("idle_demo_release_gate", "deploy/staging/release_gate.py")
check = load_module("idle_demo_health_check", "scripts/vps_health_check.py")


def health():
    return {
        "status": "degraded",
        "process_role": "trading", "runtime_revision": "candidate",
        "runtime": {"state": "HEALTHY", "lease": {"held_by_this_process": True,
                    "heartbeat_age_seconds": 1}, "scheduler": {"cycles_completed": 1,
                    "runner_loop_alive": True}, "database": {"disk_free_bytes": 100 * 1024**3}},
        "components": {"runtime_owns_lease": True}, "cati_production_running": True,
        "production_configuration": {"DATABASE ROLE": "PRODUCTION"},
        "discovered_accounts": 1, "synced_accounts": 1,
        "reconciliation_health": "NOT_SYNCED", "risk_engine_health": "AWAITING_ACCOUNT_RISK",
        "idle_demo_onboarding_accounts": 1, "infrastructure_ready_accounts": 1,
        "market_data_status": "COLLECTING", "trading": {"broker_sync_max_age_seconds": 10,
                    "latest_decision": {"age_seconds": 10}},
        "demo_system_gate": False, "live_system_gate": False, "broker_mutations_disabled": True,
    }


def verdict(body, acceptance=True):
    return gate.evaluate(200, body, emergency_status=401, require_supervised=True,
                         acceptance=acceptance, expect_revision="candidate")["verdict"]


def checks(body, acceptance=True, require_demo=False):
    return dict((name, level) for level, name, _ in check.evaluate(
        body, max_broker_sync_age=180, max_decision_age=7800, allow_live_gate=False,
        expect_revision="candidate", acceptance=acceptance, require_demo=require_demo))


def test_sealed_idle_demo_acceptance_only():
    body = health()
    assert verdict(body) == gate.READY
    assert all(level == check.OK for level in checks(body).values())
    assert verdict(body, acceptance=False) == gate.DEGRADED
    assert checks(body, acceptance=False, require_demo=True)["risk_engine"] == check.FAIL


@pytest.mark.parametrize("changes", [
    {"synced_accounts": 0}, {"infrastructure_ready_accounts": 0},
    {"idle_demo_onboarding_accounts": True}, {"idle_demo_onboarding_accounts": 0},
    {"demo_system_gate": True}, {"live_system_gate": True}, {"broker_mutations_disabled": False},
    {"discovered_accounts": 2},
])
def test_failure_still_blocks(changes):
    body = {**health(), **changes}
    assert verdict(body) != gate.READY
    assert check.FAIL in checks(body).values()


def test_stale_snapshot_still_fails_strict_health():
    body = health()
    body["trading"]["broker_sync_max_age_seconds"] = 181
    assert checks(body)["broker_sync"] == check.FAIL


def test_runtime_onboarding_classification():
    from app.trading_intelligence.integration.production_runtime import _infrastructure_account_ready
    now = 100_000
    evidence = {"status": "SYNCED_READ_ONLY", "entry_permission": "BLOCKED",
                "open_position_count": 0, "ordinary_order_count": 0,
                "conditional_order_count": 0, "orders_observed_at": now}
    account = {"status": "SYNCED", "environment": "DEMO",
               "idle_demo_onboarding": True, "reconciliation_status": "ACCOUNT_OWNER_MAPPING_REQUIRED",
               "orders_read": "ACCOUNT_WIDE", "orders": [], "protection_uncertain": [],
               "account_reconciliation": evidence}
    assert _infrastructure_account_ready(account, now)
    for changes in ({"environment": "LIVE"}, {"status": "STALE"},
                    {"orders_read": "SKIPPED_IDLE_ACCOUNT"}, {"orders": [{}]},
                    {"protection_uncertain": [{}]}, {"idle_demo_onboarding": False},
                    {"reconciliation_status": "ACCOUNT_EXECUTION_OWNER_AMBIGUOUS"},
                    {"account_reconciliation": None}):
        assert not _infrastructure_account_ready({**account, **changes}, now)
    for changes in ({"conditional_order_count": 1}, {"status": "READ_UNAVAILABLE"},
                    {"status": "UNMANAGED_BROKER_EXPOSURE"}, {"entry_permission": "ALLOWED"}):
        assert not _infrastructure_account_ready(
            {**account, "account_reconciliation": {**evidence, **changes}}, now)
    assert not _infrastructure_account_ready(account, now + 120_001)
    assert not _infrastructure_account_ready(account, now - 1)


def test_strategy_owned_account_still_requires_risk_context():
    from app.trading_intelligence.integration.production_runtime import _infrastructure_account_ready
    account = {"status": "SYNCED", "environment": "DEMO", "reconciliation_status": "SYNCED"}
    assert not _infrastructure_account_ready(account, 100_000)
    assert _infrastructure_account_ready({**account, "risk": {"equity": 100}}, 100_000)


def test_demo_release_profile_checks_explicit_gate_state_and_reconciliation():
    body = {**health(), "status": "ok", "reconciliation_health": "SYNCED",
            "risk_engine_health": "HEALTHY", "demo_system_gate": True,
            "broker_mutations_disabled": False}
    body["trading"]["auto_trading_enabled_accounts"] = 1

    def demo_verdict(value, emergency=401):
        return gate.evaluate(200, value, emergency_status=emergency, require_demo=True,
                             expect_revision="candidate")["verdict"]

    assert demo_verdict(body) == gate.READY
    assert verdict(body) == gate.UNSAFE
    assert all(level == check.OK for level in checks(body, acceptance=False, require_demo=True).values())
    for change in ({"demo_system_gate": False}, {"live_system_gate": True},
                   {"live_system_gate": None}, {"broker_mutations_disabled": True}):
        assert demo_verdict({**body, **change}) == gate.UNSAFE
    assert demo_verdict(body, emergency=200) == gate.UNSAFE
    assert demo_verdict(body, emergency=None) == gate.NOT_READY
    assert demo_verdict({**body, "reconciliation_health": "NOT_SYNCED"}) == gate.DEGRADED
    assert demo_verdict({**body, "runtime_revision": "wrong"}) == gate.NOT_READY


def test_both_release_profile_requires_live_build_and_explicit_gates():
    body = {**health(), "status": "ok", "reconciliation_health": "SYNCED",
            "risk_engine_health": "HEALTHY", "demo_system_gate": True,
            "live_system_gate": True, "broker_mutations_disabled": False}
    body["production_configuration"]["LIVE BUILD"] = "LIVE_BUILD_CAPABLE"
    body["trading"]["auto_trading_enabled_accounts"] = 1

    def live_verdict(value):
        return gate.evaluate(200, value, emergency_status=401, require_live=True,
                             expect_revision="candidate")["verdict"]

    assert live_verdict(body) == gate.READY
    assert verdict(body, acceptance=False) == gate.UNSAFE
    checks = check.evaluate(body, max_broker_sync_age=180, max_decision_age=7800,
                            allow_live_gate=False, expect_revision="candidate", require_live=True)
    assert all(level == check.OK for level, _, _ in checks)
    for changes in ({"live_system_gate": False}, {"demo_system_gate": False},
                    {"broker_mutations_disabled": True}, {"production_configuration": {"LIVE BUILD": "NOT_CAPABLE"}}):
        assert live_verdict({**body, **changes}) == gate.UNSAFE
