#!/bin/bash
# Installed by an operator. SSH cannot provide paths, Compose args, env or ref names.
set -euo pipefail
umask 077
export LC_ALL=C
[ "$#" -eq 3 ] && [[ "$1" =~ ^[0-9a-f]{40}$ ]] || exit 2
revision="$1"
source /usr/local/lib/cosmicforge-trading/vps/host-env.sh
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
for service in bot-backend user-backend admin-backend; do
  image="cosmicforge/$service:$revision"
  if vps_accepted "$revision"; then
    "$DOCKER" image inspect "$image" >/dev/null
  else
    "$DOCKER" build -f "$VPS_LIB/containers/backend.Dockerfile" \
      --build-arg "SERVICE=$service" --build-arg "BUILD_REVISION=$revision" \
      --label "org.opencontainers.image.revision=$revision" -t "$image" "$build_dir"
  fi
done
release_diagnostic SAFE_PROFILE
for service in bot-trading user-backend admin-backend; do
  compose_at "$revision" run --rm --no-deps -T "$service" python -c \
    'from app.core.config import settings
from shared_lib.core.security.broker_security import assert_broker_encryption_configured
settings.assert_production_secrets()
assert_broker_encryption_configured()
import sys
expected_demo = sys.argv[1] == "true"
if (not settings.production or settings.LIVE_ORDER_SUBMISSION_ENABLED
        or settings.DEMO_ORDER_SUBMISSION_ENABLED != expected_demo
        or settings.BROKER_MUTATIONS_DISABLED == expected_demo):
    raise SystemExit("Unsafe or mismatched VPS release profile")' "$VPS_DEMO_ENABLED"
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
