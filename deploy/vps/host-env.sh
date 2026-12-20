# shellcheck shell=bash
# Loaded by the root-installed launcher and by operators for manual rollback.
VPS_LIB=/usr/local/lib/cosmicforge-trading
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
export COMPOSE_PROJECT_NAME=cosmicforge-trading COMPOSE_PROFILES=
export STAGING_ENV_FILE=/etc/cosmicforge-trading/trading.env
export POSTGRES_PASSWORD_FILE=/etc/cosmicforge-trading/secrets/postgres_password
export DEPLOY_STATE_DIR=/var/lib/cosmicforge-trading/deploy-state
export DEPLOY_BACKUP_DIR=/var/backups/cosmicforge-trading
export DEPLOY_COMPOSE_OVERRIDE="$VPS_LIB/vps/compose.yml"
export DEPLOY_VPS=1 DEPLOY_API_SERVICES="bot-api user-backend admin-backend"
export DEPLOY_REQUIRE_SUPERVISED=1 DEPLOY_STRICT_HEALTH_CHECK=1
# Root-owned activation setting: never supplied by SSH or GitHub Actions.
# Missing file preserves the sealed baseline; one exact word, no shell evaluation.
VPS_RELEASE_MODE=SEALED
if [ -e /etc/cosmicforge-trading/release-mode ] || [ -L /etc/cosmicforge-trading/release-mode ]; then
  [ -f /etc/cosmicforge-trading/release-mode ] && [ ! -L /etc/cosmicforge-trading/release-mode ] &&
    [ "$(stat -c '%u:%a' /etc/cosmicforge-trading/release-mode)" = 0:600 ] ||
    { echo "Invalid ownership or permissions of VPS release-mode"; return 2; }
  VPS_RELEASE_MODE="$(cat /etc/cosmicforge-trading/release-mode)"
fi
case "$VPS_RELEASE_MODE" in
  SEALED) export VPS_ACCEPTANCE=true VPS_DEMO_ENABLED=false ;;
  DEMO) export VPS_ACCEPTANCE=false VPS_DEMO_ENABLED=true ;;
  *) echo "Unsupported VPS release-mode"; return 2 ;;
esac
export DEPLOY_READY_TIMEOUT_S=900 DEPLOY_ROLLBACK_READY_TIMEOUT_S=900
export DOCKER_BIN=/usr/bin/docker PYTHON_BIN=/usr/bin/python3
VPS_GATEWAY_BRIDGE_IP="$("$DOCKER_BIN" network inspect --format '{{range .IPAM.Config}}{{println .Gateway}}{{end}}' "${COMPOSE_PROJECT_NAME}_default" |
  awk '/^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/ { print; exit }')"
[ -n "$VPS_GATEWAY_BRIDGE_IP" ] || { echo "Existing Docker bridge gateway is unavailable"; return 2; }
export VPS_GATEWAY_BRIDGE_IP
