# shellcheck shell=bash
# Shared by deploy.sh, rollback.sh and restore.sh (Section H, Step 5.6). Sourced, never executed.
#
# Every setting below defaults to the production behaviour. They exist so the real scripts can be exercised
# against a fake docker in tests (backends/bot-backend/tests/deploy/) and on CI's Docker with short timeouts;
# none of them removes a step or a check.
#
#   DOCKER_BIN                 docker client                                   (default: docker)
#   PYTHON_BIN                 host python for the release gate and JSON        (default: python3)
#   DEPLOY_STATE_DIR           state, transcripts, verdicts, archived logs      (default: deploy/staging/.deploy-state)
#   DEPLOY_BACKUP_DIR          platform database dumps                          (default: deploy/staging/backups)
#   DEPLOY_COMPOSE_OVERRIDE    an extra compose file layered on the staging one (CI: no-egress network)
#   DEPLOY_API_SERVICES        the API tier, space separated  (default: bot-api user-backend admin-backend
#                              user-frontend admin-frontend)
#   DEPLOY_READY_TIMEOUT_S     how long a started release may take to pass the release gate     (default: 300)
#   DEPLOY_ROLLBACK_READY_TIMEOUT_S  the same for the automatic rollback deploy.sh runs   (default: the above)
#   DEPLOY_POLL_INTERVAL_S     release gate poll interval                                       (default: 5)
#   DEPLOY_STOP_GRACE_S        SIGTERM grace of a trading process; at least 75: the runtime's drain budget
#                              (cycle 15 s + production cycle 30 s + HTTP graceful shutdown 20 s)  (default: 120)
#   DEPLOY_DB_TIMEOUT_S        how long PostgreSQL may take to accept connections               (default: 120)
#   DEPLOY_REQUIRE_SUPERVISED  1: refuse a release whose trading runtime is unsupervised (production profile)
#   DEPLOY_STRICT_HEALTH_CHECK 1: also require scripts/vps_health_check.py to pass (production-profile host)
#   COMPOSE_PROFILES           read by docker compose itself; "multi-worker" adds bot-trading-assigned to the
#                              trading phase (off by default; see the compose file)

STAGING_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DOCKER="${DOCKER_BIN:-docker}"
PY="${PYTHON_BIN:-python3}"
STATE="${DEPLOY_STATE_DIR:-$STAGING_DIR/.deploy-state}"
BACKUPS="${DEPLOY_BACKUP_DIR:-$STAGING_DIR/backups}"
COMPOSE=("$DOCKER" compose -f "$STAGING_DIR/docker-compose.staging.yml")
if [ -n "${DEPLOY_COMPOSE_OVERRIDE:-}" ]; then COMPOSE+=(-f "$DEPLOY_COMPOSE_OVERRIDE"); fi
if [ "${DEPLOY_VPS:-0}" = 1 ]; then COMPOSE+=(--env-file /dev/null); fi
read -r -a API_SERVICES <<< "${DEPLOY_API_SERVICES:-bot-api user-backend admin-backend user-frontend admin-frontend}"
TRADING_SERVICES=(bot-trading)
case ",${COMPOSE_PROFILES:-}," in *,multi-worker,*) TRADING_SERVICES+=(bot-trading-assigned) ;; esac
READY_TIMEOUT_S="${DEPLOY_READY_TIMEOUT_S:-300}"
POLL_S="${DEPLOY_POLL_INTERVAL_S:-5}"
GRACE_S="${DEPLOY_STOP_GRACE_S:-120}"
DB_TIMEOUT_S="${DEPLOY_DB_TIMEOUT_S:-120}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"          # names the backup of this run
RUN_ID="$STAMP-p$$"                         # names this run's transcript, verdicts, drain record and logs
LAST_VERDICT='{"verdict": "NOT_EVALUATED"}'
LOCK_OWNED=0

for _v in READY_TIMEOUT_S POLL_S GRACE_S DB_TIMEOUT_S; do
  [[ "${!_v}" =~ ^[0-9]+$ ]] || { echo "invalid $_v=${!_v}: whole seconds expected"; exit 2; }
done
[ "$GRACE_S" -ge 75 ] || { echo "DEPLOY_STOP_GRACE_S=$GRACE_S is below the trading drain budget (75 s)"; exit 2; }
mkdir -p "$STATE" "$STATE/logs" "$BACKUPS"

valid_tag() { [[ "${1:-}" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]]; }

vps_accepted() {
  grep -Fxq -- "$1" "$STATE/vps-accepted-tags" 2>/dev/null
}

# Optional root-created per-attempt file. Actions receives only a fixed code,
# while the detailed transcript and journal stay on the host.
release_diagnostic() {
  local report="${CFTRADEX_RELEASE_DIAGNOSTIC_FILE:-}"
  if [[ -n "$report" && -f "$report" && ! -L "$report" ]]; then
    printf '%s\n' "$1" > "$report" || :
  fi
}

venue_review_refused() {
  release_diagnostic "$1"
  printf 'Venue review refused (%s). Verify independent venue protection again.\n' "$1"
}

# Only the first transition from an empty paper installation needs discovery.
# Check the RUNNING service and its actual stores at every call, including the
# one immediately before drain. Never create or refresh a venue attestation.
empty_paper_installation() {
  local runtime platform
  [[ "${DEPLOY_VPS:-}" = 1 && "${VPS_ACCEPTANCE:-}" = true && "${VPS_DEMO_ENABLED:-}" = false ]] || return 1
  runtime="$(compose_at "$1" exec -T bot-trading python -I - <<'PY'
import os
import sqlite3
from urllib.parse import urlsplit

env = os.environ
if env.get("PROCESS_ROLE") != "trading" or env.get("EXECUTION_MODE", "").lower() != "paper":
    raise SystemExit("Serving process is not a paper trading worker")
if any(env.get(k, "").lower() != "false" for k in ("LIVE_ORDER_SUBMISSION_ENABLED", "DEMO_ORDER_SUBMISSION_ENABLED")):
    raise SystemExit("Order submission settings require review")
if any(env.get(venue + suffix) for venue in ("BINANCE", "BYBIT", "BINGX") for suffix in ("_API_KEY", "_API_SECRET")):
    raise SystemExit("Legacy venue configuration requires review")
pg = urlsplit(env.get("PLATFORM_DATABASE_URL", ""))
if pg.scheme not in ("postgresql", "postgres") or pg.hostname != "postgres" or (pg.port or 5432) != 5432 or pg.path != "/cosmicforge" or pg.query or pg.fragment:
    raise SystemExit("Unexpected platform database")
path = "/var/lib/cosmicforge/cosmicforge.db"
if env.get("DATABASE_URL") != "sqlite:///" + path:
    raise SystemExit("Unexpected runtime database")
# mode=ro fails on a missing database. Do not ignore WAL or enumerate credentials.
with sqlite3.connect("file:" + path + "?mode=ro", uri=True, timeout=5) as db:
    db.execute("PRAGMA query_only=ON")
    empty, = db.execute("""
        SELECT NOT EXISTS (SELECT 1 FROM broker_accounts)
           AND NOT EXISTS (SELECT 1 FROM broker_credentials)
           AND NOT EXISTS (SELECT 1 FROM broker_audit_log)
    """).fetchone()
    print("EMPTY" if empty == 1 else "REVIEW")
PY
)" || return 1
  [[ "$runtime" = EMPTY ]] || return 1
  platform="$(compose_at "$1" exec -T postgres psql -XAtwq -v ON_ERROR_STOP=1 -U cosmicforge -d cosmicforge -c '
    BEGIN READ ONLY;
    SET LOCAL statement_timeout = 5000;
    SET LOCAL row_security = off;
    SELECT NOT EXISTS (SELECT 1 FROM public.platform_accounts)
       AND NOT EXISTS (SELECT 1 FROM public.platform_order_intents)
       AND NOT EXISTS (SELECT 1 FROM public.platform_order_slots);
    ROLLBACK;')" || return 1
  [[ "$platform" = t ]]
}

require_venue_review() {
  if empty_paper_installation "$1"; then
    echo "Verified empty paper installation for $1 -> $2. No manual venue review required."
    return 0
  fi
  # Only an operator can attest to independent protection on other installations.
  local proof="$STATE/venue-review" from to outcome checked extra now
  if ! [[ -f "$proof" && ! -L "$proof" ]] || [ "$(stat -c '%u:%a' "$proof")" != 0:600 ]; then
    venue_review_refused VENUE_REVIEW_MISSING_OR_UNSAFE
    return 1
  fi
  if ! read -r from to outcome checked extra < "$proof" ||
      ! [[ -z "$extra" && "$outcome" =~ ^(NO_EXPOSURE|VENUE_PROTECTED)$ && "$checked" =~ ^[1-9][0-9]{9}$ ]]; then
    venue_review_refused VENUE_REVIEW_INVALID
    return 1
  fi
  if [[ "$from" != "$1" || "$to" != "$2" ]]; then
    venue_review_refused VENUE_REVIEW_REVISION_MISMATCH
    return 1
  fi
  now="$(date -u +%s)"
  if (( checked > now )); then
    venue_review_refused VENUE_REVIEW_FUTURE_TIMESTAMP
    return 1
  fi
  if (( now - checked > 3600 )); then
    venue_review_refused VENUE_REVIEW_EXPIRED
    return 1
  fi
}

stop_vps_release() {
  local tag="$1" rc=0
  stop_trading_service "$tag" bot-trading "$tag" || rc=1
  compose_at "$tag" stop -t 30 "${API_SERVICES[@]}" healthcheck ops-tick || rc=1
  return "$rc"
}

image_of() {  # compose service -> image repository, in REPLY (no subshell)
  case "$1" in
    bot-api|bot-trading|bot-trading-assigned|healthcheck|migrate|ops-tick) REPLY=bot-backend ;;
    *) REPLY="$1" ;;
  esac
}

compose_at() {  # compose_at TAG <compose args...>: the stack file interpolated with IMAGE_TAG=TAG
  local tag="$1"; shift
  IMAGE_TAG="$tag" "${COMPOSE[@]}" "$@"
}

require_live_recovery_images() {
  local tag="$1" service
  for service in bot-backend user-backend admin-backend; do
    "$DOCKER" run --rm --network none --read-only --cap-drop ALL \
      --security-opt no-new-privileges -e CFTRADEX_RELEASE_PUBLIC_KEY_B64 \
      --entrypoint python "cosmicforge/$service:$tag" \
      -c 'from shared_lib.core.live_build import live_build_capable; assert live_build_capable(), "Rollback artifact is not live capable"' || return 1
  done
}

schema_range() {  # the schema range an image understands, read from the image itself
  "$DOCKER" run --rm -w /srv/cosmicforge/backends/shared "cosmicforge/bot-backend:$1" \
    python -m shared_lib.persistence.sql build-range
}

schema_compatible() {  # schema_compatible RANGE_TAG: can RANGE_TAG's image run on the database as it is now?
  local range bounds
  range="$(schema_range "$1")" || return 1
  bounds="$("$PY" -c 'import json, sys; r = json.loads(sys.argv[1]); print(int(r["app_schema_min"]), int(r["app_schema_max"]))' \
    "$range")" || return 1
  run_migration "$1" python -m shared_lib.persistence.sql check-compat \
    --app-min "${bounds% *}" --app-max "${bounds#* }"
}

run_migration() {
  local tag="$1"; shift
  local opts=()
  # PostgreSQL is already running. A Compose dependency start can recreate it.
  if [ "${DEPLOY_VPS:-0}" = 1 ]; then opts+=(--no-deps -T); fi
  compose_at "$tag" run --rm "${opts[@]}" migrate "$@"
}

record_result() {  # operation status phase from_tag to_tag serving_tag [detail]
  local line
  line="$("$PY" -c 'import json, sys, time
keys = ("operation", "status", "phase", "from_tag", "to_tag", "serving_tag", "detail")
d = dict(zip(keys, sys.argv[1:]))
d["at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
print(json.dumps(d, sort_keys=True))' "$@")"
  write_state last_result.json "$line"
  printf '%s\n' "$line" >> "$STATE/history.jsonl"
  echo "result: $line"
}

write_state() {
  printf '%s\n' "$2" > "$STATE/.$1-$RUN_ID"
  mv -fT "$STATE/.$1-$RUN_ID" "$STATE/$1"
}

vps_require_current_main() {
  local tip
  tip="$(/usr/sbin/runuser -u cftrading -- /usr/bin/git -C /opt/cosmicforge-trading/repo \
    ls-remote --exit-code git@github.com:CosmicforgeHealthnet/cosmicforge-bot.git refs/heads/main)" ||
    { release_diagnostic MAIN_LOOKUP_FAILED; return 1; }
  [[ "$tip" == "$1"$'\t'refs/heads/main ]] || { release_diagnostic MAIN_REVISION_MISMATCH; echo "Refused: $1 is no longer the main tip"; return 1; }
}

acquire_lock() {  # one deploy / rollback / restore at a time; deploy.sh hands its lock to the rollback it runs
  if [ -n "${DEPLOY_LOCK_HELD:-}" ] && [ "$DEPLOY_LOCK_HELD" = "$STATE/lock" ] && [ -d "$STATE/lock" ]; then
    return 0
  fi
  if ! mkdir "$STATE/lock" 2>/dev/null; then
    echo "REFUSED: another operation holds $STATE/lock ($(cat "$STATE/lock/owner" 2>/dev/null || echo unknown))."
    echo "Remove that directory only after confirming no deploy, rollback or restore is running."
    exit 9
  fi
  echo "$1 pid=$$ at=$STAMP" > "$STATE/lock/owner"
  LOCK_OWNED=1
  export DEPLOY_LOCK_HELD="$STATE/lock"
}

release_lock() { if [ "$LOCK_OWNED" = 1 ]; then rm -rf "$STATE/lock"; LOCK_OWNED=0; fi; }

wait_database_ready() {  # TAG: PostgreSQL started (never recreated here) and accepting connections
  local deadline=$((SECONDS + DB_TIMEOUT_S))
  if [ "${DEPLOY_VPS:-0}" = 1 ]; then
    local cid
    cid="$(compose_at "$1" ps -aq postgres)" || return 1
    [ -n "$cid" ] || { echo "Existing PostgreSQL container missing"; return 1; }
    "$DOCKER" start "$cid" >/dev/null || return 1
  else
    compose_at "$1" up -d --no-recreate postgres
  fi
  until compose_at "$1" exec -T postgres pg_isready -U cosmicforge -d cosmicforge >/dev/null 2>&1; do
    if [ "$SECONDS" -ge "$deadline" ]; then echo "PostgreSQL not accepting connections within ${DB_TIMEOUT_S}s"; return 1; fi
    sleep "$POLL_S"
  done
  echo "database ready"
}

archive_logs() {  # TAG LABEL SERVICE...: keep outgoing containers' logs; a recreated container loses its own
  local tag="$1" label="$2" name; shift 2
  name="$1"; [ "$#" -gt 1 ] && name="api-tier"
  compose_at "$tag" logs --no-color --timestamps "$@" > "$STATE/logs/$RUN_ID-$name-$label.log" 2>&1 || true
}

stop_trading_service() {  # TAG SERVICE OUTGOING: graceful stop (SIGTERM, GRACE_S) and a record of how it ended
  local tag="$1" svc="$2" outgoing="$3" ids id out code oom outcome="NOT_RUNNING" log quiesce=not_logged
  ids="$(compose_at "$tag" ps -q "$svc" 2>/dev/null || true)"
  compose_at "$tag" stop -t "$GRACE_S" "$svc" || return 1
  for id in $ids; do
    out="$("$DOCKER" inspect -f '{{.State.ExitCode}} {{.State.OOMKilled}}' "$id" 2>/dev/null || echo "unknown false")"
    code="${out%% *}"; oom="${out##* }"
    case "$code" in
      0) outcome="DRAINED" ;;                       # SIGTERM -> uvicorn shutdown -> quiesce -> clean exit
      137) outcome="KILLED_AFTER_GRACE" ;;          # SIGKILL: the drain did not finish within GRACE_S
      143) outcome="EXITED_ON_SIGTERM" ;;           # ended by the signal; "quiesce" says whether it drained first
      *) outcome="EXIT_$code" ;;
    esac
    [ "$oom" = true ] && outcome="OOM_KILLED"
  done
  archive_logs "$tag" "$outgoing" "$svc"           # after the stop: the shutdown lines are in it
  log="$STATE/logs/$RUN_ID-$svc-$outgoing.log"
  if grep -q '\[RUNTIME_SHUTDOWN\] clean=True' "$log" 2>/dev/null; then quiesce=clean
  elif grep -q '\[RUNTIME_SHUTDOWN\] clean=' "$log" 2>/dev/null; then quiesce=unclean; fi
  printf '{"service": "%s", "outgoing_tag": "%s", "outcome": "%s", "quiesce": "%s", "grace_s": %s}\n' \
    "$svc" "$outgoing" "$outcome" "$quiesce" "$GRACE_S" >> "$STATE/drain-$RUN_ID.jsonl"
  echo "stopped $svc ($outgoing): $outcome; runtime quiesce in its log: $quiesce"
  case "$outcome" in DRAINED|NOT_RUNNING) ;; *)
    echo "WARNING: $svc did not drain cleanly ($outcome). Its lease is taken over by the replacement, which"
    echo "recovers unknown submissions by read-back before it submits anything; review $STATE/logs." ;;
  esac
  if [ "${DEPLOY_VPS:-0}" = 1 ]; then
    case "$outcome" in DRAINED|NOT_RUNNING|EXITED_ON_SIGTERM) ;; *) return 1 ;; esac
    [ "$quiesce" != unclean ] || return 1
  fi
}

release_gate() {  # TAG SERVICE: ask the trading process itself; print the verdict; return the gate's status
  local tag="$1" svc="$2" out code body ecode="" args=()
  out="$(compose_at "$tag" exec -T "$svc" curl -sS -m 10 -w '\n%{http_code}' \
          'http://127.0.0.1:8000/health?ready=1' 2>/dev/null)" || true
  code="${out##*$'\n'}"; body="${out%$'\n'*}"
  [[ "$code" =~ ^[0-9]{3}$ ]] || { code=0; body=""; }
  if [ "$code" = 200 ]; then
    ecode="$(compose_at "$tag" exec -T "$svc" curl -sS -m 10 -o /dev/null -w '%{http_code}' \
              'http://127.0.0.1:8000/api/v1/admin/emergency/status' 2>/dev/null)" || true
    [[ "$ecode" =~ ^[0-9]{3}$ ]] && args+=(--emergency-status "$ecode")
  fi
  [ "${DEPLOY_REQUIRE_SUPERVISED:-0}" = 1 ] && args+=(--require-supervised)
  if [ "${DEPLOY_VPS:-0}" = 1 ]; then
    args+=(--expect-revision "$tag")
    case "${VPS_ACCEPTANCE:-true}:${VPS_DEMO_ENABLED:-false}:${VPS_LIVE_ENABLED:-false}" in
      true:false:false) args+=(--acceptance) ;;
      false:true:false) args+=(--require-demo) ;;
      false:true:true) args+=(--require-live) ;;
      *) echo "Invalid VPS release profile" >&2; return 2 ;;
    esac
  fi
  # several trading processes: exactly one holds the runtime-owner lease, not necessarily this one
  [ "${#TRADING_SERVICES[@]}" -gt 1 ] && args+=(--lease-optional)
  printf '%s' "$body" | "$PY" "$STAGING_DIR/release_gate.py" --http-status "$code" ${args[@]+"${args[@]}"}
}

wait_release_ready() {  # TAG SERVICE: until the release gate accepts, or the deadline; never sends a mutation
  local tag="$1" svc="$2" deadline=$((SECONDS + READY_TIMEOUT_S)) rc
  while :; do
    rc=0; LAST_VERDICT="$(release_gate "$tag" "$svc")" || rc=$?
    printf '%s\n' "$LAST_VERDICT" > "$STATE/verdict-$RUN_ID-$svc.json"
    if [ "$rc" -eq 0 ]; then echo "release gate ($svc, $tag): $LAST_VERDICT"; return 0; fi
    if [ "$rc" -eq 12 ]; then echo "release gate ($svc, $tag): $LAST_VERDICT -- never accepted"; return 1; fi
    if [ "$SECONDS" -ge "$deadline" ]; then
      echo "release gate ($svc, $tag) not passed within ${READY_TIMEOUT_S}s: $LAST_VERDICT"; return 1
    fi
    sleep "$POLL_S"
  done
}

strict_health_check() {  # TAG: gate VPS releases on all long-running services and the trading report
  if [ "${DEPLOY_VPS:-0}" = 1 ]; then
    wait_vps_health "$1"
    return
  fi
  local rc=0
  compose_at "$1" exec -T bot-trading python /srv/cosmicforge/scripts/vps_health_check.py \
    --url http://127.0.0.1:8000 --json > "$STATE/health-check-$RUN_ID.json" 2>&1 || rc=$?
  if [ "${DEPLOY_STRICT_HEALTH_CHECK:-0}" = 1 ]; then
    [ "$rc" -eq 0 ] || { echo "strict health check failed (exit $rc): $STATE/health-check-$RUN_ID.json"; return 1; }
  else
    echo "health check report (evidence, not gating unless DEPLOY_STRICT_HEALTH_CHECK=1; exit $rc):"
    echo "  $STATE/health-check-$RUN_ID.json"
  fi
}

wait_vps_health() {
  local tag="$1" deadline=$((SECONDS + READY_TIMEOUT_S)) svc expected count cid desired_image healthy mode
  case "${VPS_ACCEPTANCE:-true}:${VPS_DEMO_ENABLED:-false}:${VPS_LIVE_ENABLED:-false}" in
    true:false:false) mode=--acceptance ;;
    false:true:false) mode=--require-demo ;;
    false:true:true) mode=--require-live ;;
    *) echo "Invalid VPS release profile" >&2; return 2 ;;
  esac
  while :; do
    healthy=1
    for svc in bot-trading bot-api user-backend admin-backend healthcheck ops-tick; do
      image_of "$svc"
      desired_image="$("$DOCKER" image inspect -f '{{.Id}}' "cosmicforge/$REPLY:$tag")" || return 1
      expected=1; [ "$svc" != bot-api ] || expected=2
      count=0
      for cid in $(compose_at "$tag" ps -q "$svc"); do
        count=$((count + 1))
        [ "$("$DOCKER" inspect -f '{{.Image}} {{.State.Health.Status}}' "$cid")" = "$desired_image healthy" ] || healthy=0
      done
      [ "$count" = "$expected" ] || healthy=0
    done
    if [ "$healthy" = 1 ] && compose_at "$tag" exec -T healthcheck python scripts/vps_health_check.py \
      --url http://bot-trading:8000 "$mode" --expect-revision "$tag" --json > "$STATE/health-check-$RUN_ID.json" &&
      compose_at "$tag" exec -T user-backend curl -fsS --max-time 10 http://bot-trading:8000/health >/dev/null &&
      compose_at "$tag" exec -T admin-backend curl -fsS --max-time 10 http://bot-api:8000/health >/dev/null &&
      compose_at "$tag" exec -T admin-backend curl -fsS --max-time 10 http://user-backend:8000/health >/dev/null
    then
      return 0
    fi
    [ "$SECONDS" -lt "$deadline" ] || { compose_at "$tag" ps; echo "VPS health verification timed out"; return 1; }
    sleep "$POLL_S"
  done
}

roll_trading() {  # TAG OUTGOING [DRAINED]: replace each trading process and run its release gate
  local tag="$1" outgoing="$2" drained="${3:-}" svc
  for svc in "${TRADING_SERVICES[@]}"; do
    if [ "$svc" != "$drained" ]; then stop_trading_service "$tag" "$svc" "$outgoing" || return 1; fi
    compose_at "$tag" up -d --no-deps "$svc" || { echo "$svc ($tag) did not start"; return 1; }
    wait_release_ready "$tag" "$svc" || return 1
  done
  compose_at "$tag" up -d --no-deps healthcheck || { echo "healthcheck ($tag) did not start"; return 1; }
  if ! compose_at "$tag" up -d --no-deps ops-tick; then
    [ "${DEPLOY_VPS:-0}" != 1 ] || return 1
    echo "WARNING ops-tick ($tag) did not start"
  fi
}
