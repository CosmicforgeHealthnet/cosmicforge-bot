#!/bin/bash
# The only sudo entry point. The release runs independently of the SSH connection.
set -euo pipefail
export LC_ALL=C
[ "$#" -eq 0 ] || exit 2
IFS= read -r -t 5 -n 71 request
[[ "$request" =~ ^([0-9a-f]{40})\ ([1-9][0-9]{0,18})\ ([1-9][0-9]{0,8})$ ]] || exit 2
revision="${BASH_REMATCH[1]}"
run_id="${BASH_REMATCH[2]}"
attempt="${BASH_REMATCH[3]}"
# The root-only directory isolates attempts. The worker keeps running as a
# systemd unit if SSH disconnects. Never stream its raw output to Actions.
umask 077
diagnostics="$(mktemp -d /run/cftradex-release.XXXXXXXX)"
report="$diagnostics/code"
trap 'rm -f -- "$report"; rmdir -- "$diagnostics"' EXIT
printf 'HOST_INITIALIZATION\n' > "$report"
status=0
/usr/bin/systemd-run --wait --collect --property=UMask=0077 \
  --setenv="CFTRADEX_RELEASE_DIAGNOSTIC_FILE=$report" \
  --unit="cosmicforge-release-$revision" \
  /usr/bin/python3 -I /usr/local/lib/cosmicforge-trading/vps/bundle-supervisor.py "$revision" "$run_id" "$attempt" || status=$?
if (( status != 0 )); then
  code=""
  IFS= read -r code < "$report" || code=""
  case "$code" in
    HOST_INITIALIZATION|DEPLOYMENT_LOCK|SERVING_REVISION|HOST_TOPOLOGY|GIT_PREFLIGHT|MAIN_LOOKUP_FAILED|MAIN_REVISION_MISMATCH|CI_EVIDENCE|\
    VENUE_REVIEW_MISSING_OR_UNSAFE|VENUE_REVIEW_INVALID|VENUE_REVIEW_REVISION_MISMATCH|VENUE_REVIEW_FUTURE_TIMESTAMP|VENUE_REVIEW_EXPIRED|\
    REVISION_LINEAGE|ACCEPTED_RELEASE_HEALTH|HOST_BUNDLE|HOST_BUNDLE_APPROVAL|HOST_BUNDLE_INSTALL|HOST_BUNDLE_PROMOTION|HOST_SUPERVISOR_UPGRADE_REQUIRED|IMAGE_BUILD|SAFE_PROFILE|DATABASE_TARGET|DEPLOY_PREFLIGHT|DATABASE_READY|\
    BACKUP|MIGRATION|SCHEMA_COMPATIBILITY|API_SWITCH|ENGINE_ACCEPTANCE|FINAL_HEALTH|WRITE_ACCEPTANCE|\
    ROLLED_BACK|ROLLBACK_FAILED|REJECTED_NO_SAFE_BASELINE)
      ;;
    *) code=UNKNOWN_HOST_FAILURE ;;
  esac
  printf 'CFTRADEX_RELEASE_DIAGNOSTIC=%s\n' "$code"
fi
exit "$status"
