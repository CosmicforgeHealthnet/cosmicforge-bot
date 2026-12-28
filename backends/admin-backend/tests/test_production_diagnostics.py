"""Verify workflow identity and the public-repository evidence boundary."""
import json
from types import SimpleNamespace
import time

from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import HTTPException, Response
import jwt
import pytest

from app.api import production_diagnostics as diag


def test_actions_identity_is_bound_to_the_exact_repository_and_workflow(monkeypatch):
    private = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    monkeypatch.setattr(diag, "issuer_keys", lambda _: {"fixture": private.public_key()})
    now = int(time.time())
    claims = {"iss": diag.ISSUER, "aud": diag.AUDIENCE, "iat": now, "nbf": now, "exp": now + 300,
              "sub": "repo:CosmicforgeHealthnet@210897347/cosmicforge-bot@1128569565:environment:vps-production",
              "repository_id": "1128569565",
              "repository_owner_id": "210897347", "workflow_ref": diag.WORKFLOW_REF, "ref": "refs/heads/main",
              "runner_environment": "github-hosted", "event_name": "workflow_run"}

    def token(**changed):
        return jwt.encode(claims | changed, private, algorithm="RS256", headers={"kid": "fixture"})

    assert diag.verify_workflow(token())
    for changed in ({"repository_id": "111"}, {"repository_owner_id": "111"}, {"event_name": "pull_request"},
                    {"ref": "refs/heads/another"}, {"workflow_ref": "another-workflow"}, {"sub": "no-environment"},
                    {"sub": "repo:CosmicforgeHealthnet/cosmicforge-bot:environment:vps-production"},
                    {"aud": "another-service"}, {"runner_environment": "self-hosted"}, {"exp": now + 7200}):
        assert not diag.verify_workflow(token(**changed))


@pytest.mark.parametrize("source,expected_source", [("PERIODIC_SERVICE", "PERIODIC_SERVICE"),
    ("SUPERVISED_RELEASE", "SUPERVISED_RELEASE"), ("private source", "UNAVAILABLE"),
    (None, "UNAVAILABLE"), (["private source"], "UNAVAILABLE")])
def test_actions_sees_only_fixed_check_statuses_and_no_operational_payload(monkeypatch, tmp_path, source, expected_source):
    report = tmp_path / "snapshot.json"
    report.write_text(json.dumps({"schema": diag.SCHEMA, "observed_at_unix": int(time.time()),
        "deployment": {"revision": "a" * 40, "account": "private identifier",
                       "platform_backup_header_state": "private path"},
        "source": source,
        "checks": {"containers": "PASS", "runtime": "private information", "other": "PASS",
                   "rollback_images": "PASS", "platform_backup_header": "private path"},
        "runtime": {"demo_config_enabled": True, "demo_system_gate": "private information",
                    "live_config_enabled": False, "live_system_gate": "private information",
                    "live_build_capable": True},
        "runtime_database": {"sqlite_quick_check_state": "LOCK_UNAVAILABLE", "counts": "private information"},
        "periodic_sampler": {"state": "EXECUTION_REFUSED", "last_exit_status": 203},
        "broker_aggregates": {"accounts": 12}}))
    monkeypatch.setattr(diag, "REPORT", report)
    monkeypatch.setattr(diag, "settings", SimpleNamespace(production=True))
    monkeypatch.setattr(diag, "verify_workflow", lambda token: token == "valid")
    with pytest.raises(HTTPException) as exc:
        diag.actions_snapshot(Response(), "unauthenticated")
    assert exc.value.status_code == 401
    response = Response()
    result = diag.actions_snapshot(response, "valid")
    assert result["source"] == expected_source
    assert result["checks"]["containers"] == "PASS"
    assert result["checks"]["rollback_images"] == "PASS"
    assert result["checks"]["platform_backup_header"] == "UNAVAILABLE"
    assert result["checks"]["runtime"] == "UNAVAILABLE"
    assert result["platform_backup_header_state"] == "UNAVAILABLE"
    assert result["demo_configured"] == "OPEN" and result["demo_effective"] == "UNAVAILABLE"
    assert result["live_configured"] == "CLOSED" and result["live_effective"] == "UNAVAILABLE"
    assert result["live_build"] == "CAPABLE"
    assert result["sqlite_quick_check_state"] == "LOCK_UNAVAILABLE"
    assert result["periodic_monitor_state"] == "EXECUTION_REFUSED"
    assert result["periodic_monitor_exit_status"] == 203
    assert set(result["checks"]) == set(diag.CHECKS)
    assert "private" not in json.dumps(result) and "broker_aggregates" not in result and "periodic_sampler" not in result
    assert response.headers["cache-control"] == "private, no-store"


def test_workflow_observation_error_exposes_only_fixed_states(monkeypatch, tmp_path):
    report = tmp_path / "private-path.json"
    monkeypatch.setattr(diag, "REPORT", report)
    monkeypatch.setattr(diag, "settings", SimpleNamespace(production=True))
    monkeypatch.setattr(diag, "verify_workflow", lambda token: token == "valid")
    with pytest.raises(HTTPException) as missing:
        diag.actions_snapshot(Response(), "valid")
    assert missing.value.headers["X-CF-Observation-State"] == "MISSING"
    assert missing.value.status_code == 503
    report.write_text("private payload")
    with pytest.raises(HTTPException) as invalid:
        diag.actions_snapshot(Response(), "valid")
    assert invalid.value.headers["X-CF-Observation-State"] == "INVALID"
    assert invalid.value.detail == "Production diagnostics unavailable"


@pytest.mark.parametrize("state", diag.BACKUP_HEADER_STATES)
def test_actions_projects_only_fixed_backup_reason(monkeypatch, state):
    monkeypatch.setattr(diag, "settings", SimpleNamespace(production=True))
    monkeypatch.setattr(diag, "verify_workflow", lambda _: True)
    monkeypatch.setattr(diag, "snapshot", lambda: {
        "observed_at_unix": int(time.time()), "deployment": {
            "platform_backup_header_state": state, "platform_backup_age_seconds": 12345,
        }})
    result = diag.actions_snapshot(Response(), "valid")
    assert result["platform_backup_header_state"] == state
    assert "platform_backup_age_seconds" not in result


@pytest.mark.parametrize("reason,stage,expected", [
    ("READ_DENIED", "DIRECTORY_ENUMERATION", "DIRECTORY_ENUMERATION"),
    ("READ_DENIED", "ENTRY_METADATA", "ENTRY_METADATA"),
    ("READ_DENIED", "ARCHIVE_OPEN", "ARCHIVE_OPEN"),
    ("READ_DENIED", "ARCHIVE_METADATA", "ARCHIVE_METADATA"),
    ("READ_DENIED", "HEADER_READ", "HEADER_READ"),
    ("READ_DENIED", "private path", "UNAVAILABLE"),
    ("READ_DENIED", None, "UNAVAILABLE"),
    ("HEADER_VERIFIED", "HEADER_READ", "UNAVAILABLE"),
])
def test_actions_projects_only_corresponding_fixed_read_denial_stage(monkeypatch, reason, stage, expected):
    monkeypatch.setattr(diag, "settings", SimpleNamespace(production=True))
    monkeypatch.setattr(diag, "verify_workflow", lambda _: True)
    monkeypatch.setattr(diag, "snapshot", lambda: {
        "observed_at_unix": int(time.time()), "deployment": {
            "platform_backup_header_state": reason, "platform_backup_read_denied_stage": stage,
        }})
    result = diag.actions_snapshot(Response(), "valid")
    assert result["platform_backup_read_denied_stage"] == expected
    assert "private" not in json.dumps(result)


@pytest.mark.parametrize("configured,effective,capable,expected", [
    (True, True, True, ("OPEN", "OPEN", "CAPABLE")),
    (False, False, False, ("CLOSED", "CLOSED", "NOT_CAPABLE")),
    (None, None, None, ("UNAVAILABLE", "UNAVAILABLE", "UNAVAILABLE")),
    ("private config", ["private gate"], 1, ("UNAVAILABLE", "UNAVAILABLE", "UNAVAILABLE")),
])
def test_actions_projects_only_fixed_live_activation_evidence(
        monkeypatch, configured, effective, capable, expected):
    monkeypatch.setattr(diag, "settings", SimpleNamespace(production=True))
    monkeypatch.setattr(diag, "verify_workflow", lambda _: True)
    monkeypatch.setattr(diag, "snapshot", lambda: {
        "observed_at_unix": int(time.time()),
        "runtime": {"live_config_enabled": configured, "live_system_gate": effective,
                    "live_build_capable": capable, "account_id": "private account"},
    })
    result = diag.actions_snapshot(Response(), "valid")
    assert (result["live_configured"], result["live_effective"], result["live_build"]) == expected
    assert "private" not in json.dumps(result)
