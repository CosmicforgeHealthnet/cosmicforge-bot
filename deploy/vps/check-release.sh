#!/bin/bash
# Non-mutating release-readiness check. No deployment, no order actions.
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C
umask 077
cd /
sha=81c6402198dcb82c67737fb20559abc8f35d836f
run=50299135503
repo=/opt/cosmicforge-trading/repo
state=/var/lib/cosmicforge-trading/deploy-state
[[ $EUID = 0 && $(hostname -s) = vmi3813065 ]]
cf_git() { runuser -u cftrading -- git -c core.hooksPath=/dev/null -C "$repo" "$@"; }
[[ $(cf_git rev-parse "$sha^{commit}") = "$sha" ]]
f=$(mktemp /root/cf-audit.XXXXXXXX)
trap 'rm -f -- "$f"' EXIT
cf_git show bc8182474f4c3f96ca052891882694f0f44d0ac9:deploy/vps/audit-host.py > "$f"
echo "09e59fded7984825ea861bfd5442ef2c192bd73e06d926e7990c47db84b2eaf8  $f" | sha256sum -c -
python3 -I -B - "$f" "$sha" "$run" <<'PY'
import os,runpy,sys
m=runpy.run_path(sys.argv[1])
sha=sys.argv[2]
report=m['audit'](sha,int(sys.argv[3]))
expected={'supervised_services','order_switches_in_containers','revision_in_state'}
bad=[]
for k,v in report.items():
    if 'fingerprint' in k: continue
    print(k,v)
    if k not in expected and v!='PASS': bad.append(k)
if report.get("bundle_matches")!="PASS":
    for name in m['BUNDLE']:
        try: matched=m['matching_file'](sha,name,m['ROOT']/name)
        except Exception: matched=False
        if not matched: print("Review installed file:",name)
if report.get("revision_in_state")!="8a68d9869c7a90b4bddb84a6f7fe12504f190a3b": bad.append('unexpected_revision')
if bad: sys.exit('Check before handover: '+', '.join(bad))
PY
docker compose version
test -x /usr/lib/systemd/systemd-socket-proxyd
df -h /var/lib/docker /var/backups/cosmicforge-trading
free -h | head -2
echo 'Host checks complete. No release requested.'
