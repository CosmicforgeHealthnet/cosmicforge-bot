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
exec /usr/bin/systemd-run --wait --collect --property=UMask=0077 \
  --unit="cosmicforge-release-$revision" \
  /usr/local/lib/cosmicforge-trading/vps/release.sh "$revision" "$run_id" "$attempt"
