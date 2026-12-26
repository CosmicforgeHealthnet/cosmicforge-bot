#!/bin/bash
# Forced SSH command. Never evaluate SSH_ORIGINAL_COMMAND.
set -euo pipefail
export LC_ALL=C
request=${SSH_ORIGINAL_COMMAND:-}
# Non-privileged handshake only. No shell, sudo, host state or release arguments.
if [[ "$request" == verify-access ]]; then
  echo cfdeploy-restricted-v1
  exit 0
fi
if [[ "$request" == diagnostics ]]; then
  exec /usr/bin/sudo -n /usr/bin/python3 -I /usr/local/lib/cosmicforge-trading/vps/bundle-supervisor.py diagnostics
fi
[[ "$request" =~ ^deploy\ ([0-9a-f]{40})\ ([1-9][0-9]{0,18})\ ([1-9][0-9]{0,8})$ ]] || exit 2
printf '%s %s %s\n' "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}" "${BASH_REMATCH[3]}" | /usr/bin/sudo -n /usr/local/lib/cosmicforge-trading/vps/queue-release.sh
