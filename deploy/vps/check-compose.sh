#!/usr/bin/env bash
# Run with CI's disposable staging env and password file.
set -euo pipefail
cd "$(dirname "$0")/../staging"
export STAGING_ENV_FILE="${STAGING_ENV_FILE:-$PWD/staging.env}"
export POSTGRES_PASSWORD_FILE="${POSTGRES_PASSWORD_FILE:-$PWD/secrets/postgres_password}"
export VPS_GATEWAY_BRIDGE_IP=172.17.0.1 COMPOSE_PROFILES=
VPS_DIAGNOSTICS_MOUNT="$(mktemp -d "$PWD/.diagnostics-check.XXXXXXXX")"
trap 'rmdir -- "$VPS_DIAGNOSTICS_MOUNT"' EXIT
export VPS_DIAGNOSTICS_MOUNT
compose=(docker compose -f docker-compose.staging.yml -f ../vps/compose.yml --env-file /dev/null)
"${compose[@]}" config --format json |
  python3 -c '
import json, sys
config = json.load(sys.stdin)
services = config["services"]
ports = {
    name: [(p["host_ip"], p["published"]) for p in spec["ports"]]
    for name, spec in services.items() if spec.get("ports")
}
assert ports == {
    "user-backend": [("127.0.0.1", "18000")],
    "admin-backend": [("127.0.0.1", "18100")],
}, ports
assert set(services) == {"postgres", "migrate", "bot-api", "bot-trading", "user-backend",
                         "admin-backend", "healthcheck", "ops-tick"}
for name, spec in services.items():
    if name != "postgres":
        assert 0 < float(spec["cpus"]) <= 2 and spec["mem_limit"] and spec["pids_limit"] > 0
    assert spec["restart"] == ("no" if name == "migrate" else "unless-stopped")
assert services["bot-api"]["deploy"]["replicas"] == 2
assert services["bot-trading"]["deploy"]["replicas"] == 1
for service in ("migrate", "bot-trading", "bot-api", "user-backend", "admin-backend", "ops-tick"):
    env = services[service]["environment"]
    assert env["APP_ENV"] == "PRODUCTION"
    assert env["BROKER_MUTATIONS_DISABLED"] == "true"
    for flag in ("LIVE_ORDER_SUBMISSION_ENABLED", "DEMO_ORDER_SUBMISSION_ENABLED"):
        assert env[flag] == "false"
assert services["user-backend"]["environment"]["BOT_BACKEND_URL"] == "http://bot-trading:8000"
assert services["admin-backend"]["environment"]["BOT_BACKEND_URL"] == "http://bot-api:8000"
assert services["admin-backend"]["environment"]["USER_BACKEND_URL"] == "http://user-backend:8000"
user = services["user-backend"]["environment"]
assert user["AUTH_COOKIE_SAMESITE"] == "strict" and user["AUTH_COOKIE_SECURE"] == "true"
assert not user["AUTH_COOKIE_DOMAIN"]
assert user["CORS_ALLOWED_ORIGINS"] == "https://app.cftradex.com,https://admin.cftradex.com"
assert user["PUBLIC_WEBSITE_ORIGIN"] == "https://cftradex.com"
assert services["admin-backend"]["environment"]["ADMIN_CORS_ORIGINS"] == "https://admin.cftradex.com"
report_mounts = [(service, mount) for service, spec in services.items() for mount in spec.get("volumes", [])
                 if mount["target"] == "/run/cf-production-diagnostics"]
[(service, mount)] = report_mounts
assert service == "admin-backend" and mount["type"] == "bind" and mount["read_only"] is True
assert not mount.get("bind", {}).get("create_host_path", False)
probe = services["healthcheck"]["healthcheck"]
assert not probe.get("disable") and "http://bot-trading:8000/health?ready=1" in probe["test"]
assert set(config["volumes"]) == {"pg-data", "runtime-state", "golive-anchor"}
'
# Validate real production settings in the built images with synthetic secrets.
if [ "${1:-}" = --validate-images ]; then
  for service in bot-trading user-backend admin-backend; do
    "${compose[@]}" run --rm --no-deps -T \
      -e SECRET_KEY=synthetic-ci-95mcFY48HYuxgeSaPCQYZp16 \
      -e BROKER_SECRET_KEY=synthetic-ci-C7gBGYSAmrFWxi2hNFca9tGD \
      -e CREDENTIAL_KEY=synthetic-ci-WuYuCukiD37DA7NT8gnVzq32 \
      "$service" python -c \
      'from app.core.config import settings; from shared_lib.core.security.broker_security import assert_broker_encryption_configured; assert_broker_encryption_configured(); settings.assert_production_secrets(); assert settings.production and settings.BROKER_MUTATIONS_DISABLED'
  done
fi
