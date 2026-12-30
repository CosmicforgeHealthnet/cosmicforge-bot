"""Read-only production evidence for MFA administrators and the named CI workflow."""
from functools import lru_cache
import json
from pathlib import Path
import re
from threading import Lock
import time
from urllib.request import HTTPRedirectHandler, build_opener

from fastapi import APIRouter, Depends, Header, HTTPException, Response
import jwt

from app.core.config import settings
from app.core.deps import require_admin

router = APIRouter(prefix="/api/admin/ops")
ISSUER = "https://token.actions.githubusercontent.com"
AUDIENCE = "cftradex-production-diagnostics"
REPOSITORY = "CosmicforgeHealthnet/cosmicforge-bot"
REPOSITORY_ID = "1128569565"
OWNER_ID = "210897347"
OWNER, NAME = REPOSITORY.split("/")
WORKFLOW_SUBJECT = f"repo:{OWNER}@{OWNER_ID}/{NAME}@{REPOSITORY_ID}:environment:vps-production"
WORKFLOW_REF = REPOSITORY + "/.github/workflows/production-diagnostics.yml@refs/heads/main"
REPORT = Path("/run/cf-production-diagnostics/latest.json")
SCHEMA = "cftradex.production-diagnostics/1"
HEADERS = {"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"}
KEY_REFRESH = Lock()
SOURCES = ("SUPERVISED_RELEASE", "PERIODIC_SERVICE")
CHECKS = ("accepted_revision", "containers", "container_revisions", "runtime", "live_entries_closed",
          "postgresql", "runtime_database", "stable_observation_window", "protection_and_lineage",
          "market_data", "reconciliation", "rollback_inputs", "rollback_images", "platform_backup_header",
          "resources", "periodic_monitor")
BACKUP_HEADER_STATES = ("HEADER_VERIFIED", "INVALID_HEADER", "NO_REGULAR_ARCHIVE",
                        "UNTRUSTED_ARCHIVE", "READ_DENIED", "PATH_MISSING", "IO_UNAVAILABLE")
BACKUP_READ_DENIED_STAGES = ("DIRECTORY_ENUMERATION", "ENTRY_METADATA", "ARCHIVE_OPEN", "ARCHIVE_METADATA", "HEADER_READ")
SQLITE_STATES = ("VERIFIED", "INTEGRITY_REVIEW", "BUDGET_INTERRUPTED", "LOCK_UNAVAILABLE", "IO_UNAVAILABLE")
SAMPLER_STATES = ("TIMER_INACTIVE", "EXECUTION_REFUSED", "SERVICE_FAILED", "SCRIPT_PATH_MISSING",
                  "SCRIPT_PATH_UNREADABLE", "INVOCATION_REFUSED", "NO_COMPLETION",
                  "RECENT_COMPLETION", "STALE_COMPLETION")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


@lru_cache(maxsize=2)
def issuer_keys(time_bucket):
    # The cache TTL is keyed to ten-minute buckets. A forged or stale kid
    # cannot force a new connection for every request.
    try:
        with build_opener(NoRedirect).open(ISSUER + "/.well-known/jwks", timeout=4) as response:
            payload = response.read(64 * 1024 + 1)
        if len(payload) > 64 * 1024:
            return {}
        keys = jwt.PyJWKSet.from_json(payload).keys
        return {key.key_id: key.key for key in keys if key.algorithm_name == "RS256"}
    except (OSError, ValueError, TypeError, jwt.PyJWTError):
        return {}


def verify_workflow(token: str) -> bool:
    if not token or len(token) > 8192:
        return False
    try:
        header = jwt.get_unverified_header(token)
        kid = header.get("kid")
        if header.get("alg") != "RS256" or not isinstance(kid, str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,128}", kid):
            return False
        with KEY_REFRESH:
            key = issuer_keys(int(time.time()) // 600).get(kid)
        if key is None:
            return False
        claims = jwt.decode(token, key, algorithms=["RS256"], audience=AUDIENCE, issuer=ISSUER, leeway=20,
                            options={"require": ["iss", "aud", "exp", "iat", "nbf", "sub"]})
        return (claims.get("sub") == WORKFLOW_SUBJECT
                and claims.get("repository_id") == REPOSITORY_ID
                and claims.get("repository_owner_id") == OWNER_ID
                and claims.get("workflow_ref") == WORKFLOW_REF
                and claims.get("ref") == "refs/heads/main"
                and claims.get("runner_environment") == "github-hosted"
                and claims.get("event_name") in {"schedule", "workflow_dispatch", "workflow_run"}
                and type(claims["iat"]) is int and type(claims["exp"]) is int
                and 0 < claims["exp"] - claims["iat"] <= 600)
    except (ValueError, TypeError, jwt.PyJWTError):
        return False


def snapshot():
    if not settings.production:
        raise HTTPException(404, "Production diagnostics unavailable", headers=HEADERS)
    try:
        with REPORT.open("rb") as stream:
            payload = stream.read(96 * 1024 + 1)
        if len(payload) > 96 * 1024:
            raise ValueError
        data = json.loads(payload)
        if (not isinstance(data, dict) or data.get("schema") != SCHEMA
                or type(data.get("observed_at_unix")) is not int):
            raise ValueError
        return data
    except (OSError, ValueError) as exc:
        state = "INVALID" if isinstance(exc, ValueError) else {
            FileNotFoundError: "MISSING", PermissionError: "UNREADABLE",
        }.get(type(exc), "UNAVAILABLE")
        raise HTTPException(503, "Production diagnostics unavailable",
                            headers={**HEADERS, "X-CF-Observation-State": state}) from None


@router.get("/production-snapshot")
def admin_snapshot(response: Response, _admin: dict = Depends(require_admin)):
    response.headers.update(HEADERS)
    return snapshot()


def gate_state(value):
    if value is True:
        return "OPEN"
    if value is False:
        return "CLOSED"
    return "UNAVAILABLE"


@router.get("/actions-production-snapshot", include_in_schema=False)
def actions_snapshot(response: Response, x_cf_ops_identity: str = Header(default="")):
    if not settings.production or not verify_workflow(x_cf_ops_identity):
        raise HTTPException(401, "Production diagnostics identity rejected", headers=HEADERS)
    report = snapshot()
    deployment = report.get("deployment") or {}
    serving = deployment.get("revision")
    backup_header_state = deployment.get("platform_backup_header_state")
    backup_denied_stage = deployment.get("platform_backup_read_denied_stage")
    source = report.get("source")
    checks = report.get("checks") or {}
    runtime = report.get("runtime")
    runtime = runtime if isinstance(runtime, dict) else {}
    runtime_db = report.get("runtime_database")
    sqlite_state = runtime_db.get("sqlite_quick_check_state") if isinstance(runtime_db, dict) else None
    sampler = report.get("periodic_sampler") or {}
    sampler_state = sampler.get("state") if isinstance(sampler, dict) else None
    exit_status = sampler.get("last_exit_status") if isinstance(sampler, dict) else None
    response.headers.update(HEADERS)
    # This GitHub repository is public. The workflow never receives account
    # aggregates, resource observations, raw logs or incident statistics.
    return {"schema": SCHEMA, "observed_at_unix": report["observed_at_unix"],
            "source": source if source in SOURCES else "UNAVAILABLE",
            "revision": serving if isinstance(serving, str) and re.fullmatch(r"[a-f0-9]{40}", serving) else None,
            "demo_configured": gate_state(runtime.get("demo_config_enabled")),
            "demo_effective": gate_state(runtime.get("demo_system_gate")),
            "live_configured": gate_state(runtime.get("live_config_enabled")),
            "live_effective": gate_state(runtime.get("live_system_gate")),
            "live_build": ("CAPABLE" if runtime.get("live_build_capable") is True
                           else "NOT_CAPABLE" if runtime.get("live_build_capable") is False
                           else "UNAVAILABLE"),
            "sqlite_quick_check_state": sqlite_state if sqlite_state in SQLITE_STATES else "UNAVAILABLE",
            "platform_backup_header_state": backup_header_state if backup_header_state in BACKUP_HEADER_STATES else "UNAVAILABLE",
            "platform_backup_read_denied_stage": backup_denied_stage if (
                backup_header_state == "READ_DENIED" and backup_denied_stage in BACKUP_READ_DENIED_STAGES
            ) else "UNAVAILABLE",
            "periodic_monitor_state": sampler_state if sampler_state in SAMPLER_STATES else "UNAVAILABLE",
            "periodic_monitor_exit_status": exit_status if type(exit_status) is int and 0 <= exit_status <= 255 else None,
            "checks": {name: checks.get(name) if checks.get(name) in ("PASS", "REVIEW", "UNAVAILABLE")
                       else "UNAVAILABLE" for name in CHECKS}}
