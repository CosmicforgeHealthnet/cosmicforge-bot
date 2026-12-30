# shellcheck shell=bash
# Loaded by the root-installed launcher and by operators for manual rollback.
VPS_LIB="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)" || return 2
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
export COMPOSE_PROJECT_NAME=cosmicforge-trading COMPOSE_PROFILES=
export STAGING_ENV_FILE=/etc/cosmicforge-trading/trading.env
export POSTGRES_PASSWORD_FILE=/etc/cosmicforge-trading/secrets/postgres_password
export DEPLOY_STATE_DIR=/var/lib/cosmicforge-trading/deploy-state
export VPS_DIAGNOSTICS_MOUNT="$DEPLOY_STATE_DIR/production-monitor/publication"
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
export VPS_LIVE_ENABLED=false VPS_ATTESTED_BUILD=false CFTRADEX_RELEASE_PUBLIC_KEY_B64=
case "$VPS_RELEASE_MODE" in
  SEALED)
    export VPS_ACCEPTANCE=true VPS_DEMO_ENABLED=false
    # Prepare a capable recovery artifact while all mutations stay sealed.
    build_mode=/etc/cosmicforge-trading/sealed-build-mode
    if [ -e "$build_mode" ] || [ -L "$build_mode" ]; then
      [ -f "$build_mode" ] && [ ! -L "$build_mode" ] &&
        [ "$(stat -c '%u:%a' "$build_mode")" = 0:600 ] && [ "$(cat "$build_mode")" = ATTESTED ] ||
        { echo "Invalid VPS sealed-build-mode"; return 2; }
      export VPS_ATTESTED_BUILD=true
    fi
    ;;
  DEMO) export VPS_ACCEPTANCE=false VPS_DEMO_ENABLED=true ;;
  CAPABLE|BOTH)
    export VPS_ACCEPTANCE=false VPS_DEMO_ENABLED=true VPS_ATTESTED_BUILD=true
    [ "$VPS_RELEASE_MODE" != BOTH ] || export VPS_LIVE_ENABLED=true
    ;;
  *) echo "Unsupported VPS release-mode"; return 2 ;;
esac
if [ "$VPS_ATTESTED_BUILD" = true ]; then
  VPS_RELEASE_SIGNING_KEY=/etc/cosmicforge-trading/secrets/release-signing.key
  [ -f "$VPS_RELEASE_SIGNING_KEY" ] && [ ! -L "$VPS_RELEASE_SIGNING_KEY" ] &&
    [ "$(stat -c '%u:%a' "$VPS_RELEASE_SIGNING_KEY")" = 0:600 ] ||
    { echo "Root-owned release signing key required"; return 2; }
  CFTRADEX_RELEASE_PUBLIC_KEY_B64="$(openssl pkey -in "$VPS_RELEASE_SIGNING_KEY" -pubout | base64 -w0)" ||
    { echo "Cannot derive release verification key"; return 2; }
  [ -n "$CFTRADEX_RELEASE_PUBLIC_KEY_B64" ] || return 2
  export CFTRADEX_RELEASE_PUBLIC_KEY_B64
fi
export DEPLOY_READY_TIMEOUT_S=900 DEPLOY_ROLLBACK_READY_TIMEOUT_S=900
export DOCKER_BIN=/usr/bin/docker PYTHON_BIN=/usr/bin/python3
VPS_GATEWAY_BRIDGE_IP="$("$DOCKER_BIN" network inspect --format '{{range .IPAM.Config}}{{println .Gateway}}{{end}}' "${COMPOSE_PROJECT_NAME}_default" |
  awk '/^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/ { print; exit }')"
[ -n "$VPS_GATEWAY_BRIDGE_IP" ] || { echo "Existing Docker bridge gateway is unavailable"; return 2; }
export VPS_GATEWAY_BRIDGE_IP
