#!/bin/bash
# Single-host upgrade for vmi3813065. No credentials, venue writes, restarts or manual attestations.
set -euo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C
cd /
[[ "$EUID" = 0 && "$(hostname -s)" = vmi3813065 ]] || { echo "Wrong host or account"; exit 1; }
target=2143e75f72fc7c82bdbd81f981dd8e58ddf78bd5
original=8a68d9869c7a90b4bddb84a6f7fe12504f190a3b
old=cfa6042e0c0c05d5ebc0b905b47cf89e04a1b9293bd2bfac6dc8f20940044277
new=8d52e076331e301c6fbca44ed4342009e2d0d354f10ba161a6b9abe1f2ad906b
base=/usr/local/lib/cosmicforge-trading
lib="$base/staging/lib.sh"
unit=cftradex-open-user-2143e75
get_cf() { runuser -u cftrading -- git -c core.hooksPath=/dev/null -C /opt/cosmicforge-trading/repo "$@"; }
die() { echo "STOP: $1" >&2; exit 1; }
check_hash() { echo "$1  $2" | sha256sum --status -c -; }
[[ -f "$lib" && ! -L "$lib" && "$(stat -c %u "$lib")" = 0 ]] || die 'Check installed library'
if ! check_hash "$old" "$lib" && ! check_hash "$new" "$lib"; then die 'Unexpected installed version'; fi
dir=$(mktemp -d /root/cf-handover.XXXXXXXX)
get_cf show "$target:deploy/staging/lib.sh" > "$dir/lib.sh"
check_hash "$new" "$dir/lib.sh" || die 'Library checksum'
get_cf show dd2e8a3f5d55cdca1630d7279f4a64acc8f70ee7:deploy/vps/portal-gateway.py > "$dir/gateway.py"
check_hash 75b3435a04a6f6f09e8b378975cb8a7752a34421bcd42dec21b4afa02091803b "$dir/gateway.py" || die 'Gateway checksum'
bash -n "$dir/lib.sh"
# Source the new functions with the actual Compose paths by staging the library alongside the original.
source "$base/vps/host-env.sh"
pending=$(mktemp "$base/staging/.handover.XXXXXXXX")
trap 'rm -f -- "$pending"' EXIT
install -m 0644 "$dir/lib.sh" "$pending"
source "$pending"
vps_require_current_main "$target"
acquire_lock "install empty paper handover"
trap 'release_lock; rm -f -- "$pending"' EXIT
current=$(cat "$STATE/current_tag")
if [[ "$current" = "$original" ]]; then
  empty_paper_installation "$current" || die 'Automatic verification could not prove an empty paper installation'
  echo 'EMPTY PAPER VERIFIED'
elif [[ "$current" != "$target" ]] || ! vps_accepted "$target"; then
  die 'Serving revision changed'
fi
if check_hash "$old" "$lib"; then
  cp -p "$lib" "$dir/lib.before"
  mv -T "$pending" "$lib"
  echo "Backup: $dir/lib.before"
fi
check_hash "$new" "$lib" || die 'Installed library verification'
echo 'AUTOMATIC HANDOVER INSTALLED'
# The main workflow owns release, backup and rollback. Observe only this exact
# revision. Only a healthy accepted release may replace the maintenance page.
if ! systemctl is-active --quiet "$unit.service"; then
  cat > "$dir/watch.py" <<'PY'
import fcntl
import importlib.util
import os
from pathlib import Path
import sys
import time

spec = importlib.util.spec_from_file_location("routes", Path(__file__).with_name("gateway.py"))
routes = importlib.util.module_from_spec(spec)
spec.loader.exec_module(routes)
routes.SHA = sys.argv[1]
state = routes.STATE
deadline = time.monotonic() + 3 * 3600
waiting = False
while time.monotonic() < deadline:
    if not os.path.lexists(state / "lock") and (state / "current_tag").read_text().strip() == routes.SHA:
        with open("/run/cftradex-gateway.lock", "a") as guard:
            try:
                fcntl.flock(guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                if not waiting:
                    print("Gateway busy. Waiting for the current operation to finish.", flush=True)
                    waiting = True
                time.sleep(2)
                continue
            routes.ready()
            if "return 503;" in routes.SITE.read_text():
                routes.apply("")
            else:
                print("Gateway already configured. No changes.")
            sys.exit(0)
    time.sleep(2)
sys.exit("Timed out waiting for the accepted release and gateway lock. No gateway changes.")
PY
  python3 -I -m py_compile "$dir/watch.py" "$dir/gateway.py"
  systemd-run --collect --property=UMask=0077 --unit="$unit" /usr/bin/python3 -I "$dir/watch.py" "$target"
fi
echo 'READY 2143e75. Gateway check runs in the background. Admin remains closed.'
