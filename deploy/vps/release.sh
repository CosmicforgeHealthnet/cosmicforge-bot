#!/bin/bash
# Installed by an operator. SSH cannot provide paths, Compose args, env or ref names.
set -euo pipefail
umask 077
export LC_ALL=C
[ "$#" -eq 3 ] && [[ "$1" =~ ^[0-9a-f]{40}$ ]] || exit 2
revision="$1"
source "$(dirname -- "${BASH_SOURCE[0]}")/host-env.sh"
source "$VPS_LIB/staging/lib.sh"
repo=/opt/cosmicforge-trading/repo
fetch_url=git@github.com:CosmicforgeHealthnet/cosmicforge-bot.git

# Reuse GitHub's existing read-only credential; all network Git runs as cftrading.
git_read() { /usr/sbin/runuser -u cftrading -- /usr/bin/git -C "$repo" "$@"; }

assert_main_tip() {
  git_read -c core.hooksPath=/dev/null fetch --no-tags --no-recurse-submodules "$fetch_url" refs/heads/main
  git_read cat-file -e "$revision^{commit}"
  vps_require_current_main "$revision"
}

# The helper is outside the stable supervisor's file set. Its exact bytes are
# authenticated by this signed release script before any root execution.
reconcile_website_gateway() (
  release_diagnostic WEBSITE_GATEWAY
  helper="$(mktemp "$STATE/gateway-helper.XXXXXXXX")"
  trap 'rm -f -- "$helper"' EXIT
  git_read show "$revision:deploy/vps/reconcile-gateway.py" > "$helper"
  printf '%s  %s\n' '5de30a318d007c52e370c30b1d384bd03508eaf39a41833a78814f5ba8eff4ab' "$helper" | sha256sum --check --status
  "$PY" -I "$helper"
  request_production_observation
)

# Install only the digest-pinned monitor files. The stable supervisor, sudo
# and SSH paths cannot be updated through this signed release mechanism.
install_production_monitoring() (
  release_diagnostic DEPLOY_PREFLIGHT
  monitor_stage="$(mktemp -d "$STATE/monitor-stage.XXXXXXXX")"
  trap 'rm -rf -- "$monitor_stage"' EXIT
  git_read show "$revision:deploy/vps/install-production-diagnostics.py" > "$monitor_stage/installer.py"
  git_read show "$revision:deploy/vps/production-diagnostics.py" > "$monitor_stage/collector.py"
  printf '%s  %s\n' \
    '788752df3ffde84feae31a02258ebe633dce7993bca723744b5fffb74a456bb3' "$monitor_stage/installer.py" \
    'f7503ca84c7e9b731d17af671c322a413aac80a506cfcb27ce05b5dd046a9439' "$monitor_stage/collector.py" |
    sha256sum --check --status
  "$PY" -I "$monitor_stage/installer.py" "$monitor_stage/collector.py" "$revision"
)

request_production_observation() {
  if ! /usr/bin/timeout --kill-after=5s 125s "$PY" -I \
      "$STATE/production-monitor/producer.py" --supervised-revision "$revision"; then
    echo "Production monitor could not publish the supervised release observation"
  fi
  if ! /usr/bin/systemctl --no-block start cftradex-production-diagnostics.service; then
    echo "Production monitor could not queue a release observation"
  fi
}

release_diagnostic DEPLOYMENT_LOCK
acquire_lock "build and deploy $revision"
build_dir=
cleanup() {
  if [ -n "$build_dir" ]; then rm -rf -- "$build_dir"; fi
  release_lock
}
trap cleanup EXIT
trap 'exit 143' TERM
trap 'exit 130' INT

release_diagnostic SERVING_REVISION
previous="$(cat "$STATE/current_tag")"
valid_tag "$previous"
release_diagnostic HOST_TOPOLOGY
active_second_worker="$("$DOCKER" ps -q --filter label=com.docker.compose.project=cosmicforge-trading \
  --filter label=com.docker.compose.service=bot-trading-assigned)"
if [ -n "$active_second_worker" ]; then
  echo "Refused: a second trading worker is running on this project"
  exit 2
fi
# Check the host's actual mounts before creating any replacement container.
for pair in postgres:/var/lib/postgresql/data:pg-data bot-trading:/var/lib/cosmicforge:runtime-state; do
  IFS=: read -r service destination volume <<< "$pair"
  cid="$(compose_at "$previous" ps -aq "$service")"
  mount="$("$DOCKER" inspect -f '{{range .Mounts}}{{println .Destination .Name}}{{end}}' "$cid")"
  grep -Fxq "$destination ${COMPOSE_PROJECT_NAME}_$volume" <<< "$mount" ||
    { echo "Unexpected mount for $service at $destination"; exit 2; }
done
anchor="$(compose_at "$previous" ps -aq bot-trading)"
# A formerly live serving worker must retain a capable recovery artifact even
# if new LIVE entries are being disabled. CAPABLE keeps risk reduction open.
if "$DOCKER" inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$anchor" |
  grep -Fxq 'LIVE_ORDER_SUBMISSION_ENABLED=true'; then
  [ "$VPS_ATTESTED_BUILD" = true ] ||
    { echo "Refused: a previously live worker requires a live-capable recovery profile"; exit 2; }
fi
"$DOCKER" inspect -f '{{range .Mounts}}{{println .Destination .Name}}{{end}}' "$anchor" |
  grep -Fxq "/var/lib/cosmicforge-anchor ${COMPOSE_PROJECT_NAME}_golive-anchor" ||
  { echo "Unexpected existing revocation anchor; reconcile the reviewed host mount before deployment"; exit 2; }

release_diagnostic GIT_PREFLIGHT
assert_main_tip
release_diagnostic CI_EVIDENCE
"$PY" "$VPS_LIB/vps/verify-ci.py" "$@"
# Only the host operator can attest to the venue state for the first handover.
# A later deployment from a supervised, sealed baseline keeps the lock in place.
if ! vps_accepted "$previous"; then
  [ "$VPS_ACCEPTANCE" = true ] || { echo "A supervised sealed baseline is required before DEMO activation"; exit 2; }
  require_venue_review "$previous" "$revision"
fi
release_diagnostic REVISION_LINEAGE
high_water="$(cat "$STATE/vps-last-requested-revision" 2>/dev/null || echo 8a68d9869c7a90b4bddb84a6f7fe12504f190a3b)"
git_read merge-base --is-ancestor "$high_water" "$revision" ||
  { echo "Refused: revision predates or diverges from $high_water"; exit 2; }

if [ "$revision" = "$previous" ] && vps_accepted "$revision"; then
  release_diagnostic ACCEPTED_RELEASE_HEALTH
  release_gate "$revision" bot-trading
  strict_health_check "$revision"
  install_production_monitoring
  reconcile_website_gateway
  echo "$revision is already serving"
  exit 0
fi

release_diagnostic HOST_BUNDLE
build_dir="$(mktemp -d "$STATE/build.XXXXXXXX")"
# Git archive has no checkout-local files. Docker's control file remains the
# operator-reviewed copy, even when the commit changes deployment scripts.
git_read archive "$revision" | tar -xf - -C "$build_dir"
for file in containers/backend.Dockerfile staging/{deploy,rollback,restore,lib}.sh staging/{release_gate.py,docker-compose.staging.yml} vps/{compose.yml,host-env.sh,release.sh,queue-release.sh,request-release.sh,verify-ci.py}; do
  cmp -s "$VPS_LIB/$file" "$build_dir/deploy/$file" ||
    { echo "Reviewed host file differs from the tested revision: deploy/$file"; exit 2; }
done
release_diagnostic IMAGE_BUILD
if [ "$VPS_ATTESTED_BUILD" = true ]; then
  cmp -s "$VPS_LIB/containers/live-release.Dockerfile" "$build_dir/deploy/containers/live-release.Dockerfile" ||
    { echo "Reviewed live-release overlay differs from tested revision"; exit 2; }
  "$PY" "$VPS_LIB/vps/verify-ci.py" --evidence-json "$@" > "$build_dir/.ci-release-evidence.json"
fi
# The previous accepted images must also be live-capable before BOTH is allowed:
# automatic rollback must never strand a live account without recovery support.
if [ "$VPS_LIVE_ENABLED" = true ]; then
  require_live_recovery_images "$previous"
fi
for service in bot-backend user-backend admin-backend; do
  image="cosmicforge/$service:$revision"
  if vps_accepted "$revision"; then
    "$DOCKER" image inspect "$image" >/dev/null
  else
    base="$image"
    [ "$VPS_ATTESTED_BUILD" != true ] || base="$image-base"
    "$DOCKER" build -f "$VPS_LIB/containers/backend.Dockerfile" \
      --build-arg "SERVICE=$service" --build-arg "BUILD_REVISION=$revision" \
      --label "org.opencontainers.image.revision=$revision" -t "$base" "$build_dir"
    if [ "$VPS_ATTESTED_BUILD" = true ]; then
      digest="$("$DOCKER" run --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges \
        --entrypoint python "$base" -c 'from shared_lib.core.live_build import running_source_sha256; print(running_source_sha256())')"
      [[ "$digest" =~ ^[0-9a-f]{64}$ ]] || exit 2
      base_id="$("$DOCKER" image inspect -f '{{.Id}}' "$base")"
      ctx="$(mktemp -d "$build_dir/.live-overlay.XXXXXXXX")"
      mkdir "$ctx/live-release"
      "$PY" - "$build_dir/.ci-release-evidence.json" "$ctx/payload" "$service" "$digest" "$base_id" <<'PY'
import json, sys
from pathlib import Path
src, target, service, digest, base_id = sys.argv[1:]
payload = json.loads(Path(src).read_text())
payload.update(service=service, source_tree_sha256=digest, base_image_id=base_id,
               release_id="ci-" + str(payload["run_id"]) + "-" + str(payload["run_attempt"]) + "-" + service)
Path(target).write_bytes(json.dumps(payload, sort_keys=True, separators=(",", ":")).encode())
PY
      openssl pkeyutl -sign -rawin -inkey "$VPS_RELEASE_SIGNING_KEY" -in "$ctx/payload" -out "$ctx/signature"
      "$PY" - "$ctx" <<'PY'
import base64, json, sys
from pathlib import Path
ctx = Path(sys.argv[1])
doc = {"schema": "cosmicforge.ci-live-release/1", "payload": json.loads((ctx / "payload").read_bytes()),
       "signature": base64.b64encode((ctx / "signature").read_bytes()).decode()}
(ctx / "live-release/manifest.json").write_text(json.dumps(doc, sort_keys=True))
(ctx / "payload").unlink()
(ctx / "signature").unlink()
PY
      "$DOCKER" build -f "$VPS_LIB/containers/live-release.Dockerfile" --build-arg "BASE_IMAGE=$base" \
        --label "org.opencontainers.image.revision=$revision" -t "$image" "$ctx"
      rm -rf -- "$ctx"
    fi
  fi
done
install_production_monitoring
release_diagnostic SAFE_PROFILE
for service in bot-trading user-backend admin-backend; do
  compose_at "$revision" run --rm --no-deps -T "$service" python -c \
    'from app.core.config import settings
from shared_lib.core.security.broker_security import assert_broker_encryption_configured
settings.assert_production_secrets()
assert_broker_encryption_configured()
import sys
from shared_lib.core.live_build import live_build_capable
expected_demo, expected_live, expected_attested = (v == "true" for v in sys.argv[1:])
if (not settings.production or settings.LIVE_ORDER_SUBMISSION_ENABLED != expected_live
        or settings.DEMO_ORDER_SUBMISSION_ENABLED != expected_demo
        or settings.BROKER_MUTATIONS_DISABLED == expected_demo
        or (expected_attested and not live_build_capable())):
    raise SystemExit("Unsafe or mismatched VPS release profile")' "$VPS_DEMO_ENABLED" "$VPS_LIVE_ENABLED" "$VPS_ATTESTED_BUILD"
done
release_diagnostic DATABASE_TARGET
compose_at "$revision" run --rm --no-deps -T migrate python -c '
import os
from urllib.parse import urlsplit
db = urlsplit(os.environ["PLATFORM_DATABASE_URL"])
if (db.scheme, db.hostname, db.port or 5432, db.path) not in {
    ("postgresql", "postgres", 5432, "/cosmicforge"), ("postgres", "postgres", 5432, "/cosmicforge")
}:
    raise SystemExit("PLATFORM_DATABASE_URL must target the existing Compose PostgreSQL database")
'
# The runner may have been canceled during the build. Revalidate before
# authorizing database work. The existing deploy script owns recovery once started.
release_diagnostic CI_EVIDENCE
"$PY" "$VPS_LIB/vps/verify-ci.py" "$@"
# Catch runs superseded while an image was building.
vps_require_current_main "$revision"
release_diagnostic DEPLOY_PREFLIGHT
write_state vps-last-requested-revision "$revision"
bash "$VPS_LIB/staging/deploy.sh" "$revision"
reconcile_website_gateway
