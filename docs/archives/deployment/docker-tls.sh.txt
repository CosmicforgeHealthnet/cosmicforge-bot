#!/bin/bash
# CF TradeX TLS on the existing shared Docker gateway. Does not publish the
# legacy simulation or change application containers, credentials or trading.
set -Eeuo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
umask 077
cd /
gw=cosmic_gateway_dev
user=api.cftradex.com
admin=admin-api.cftradex.com
primary=dev-api.cosmicforge-healthnet.com
fail(){ printf 'STOP: %s\n' "$*" >&2; exit 1; }
[[ $EUID = 0 && $(hostname -s) = vmi3813065 ]] || fail 'Wrong host or user.'
exec 9>/run/cftradex-gateway.lock
flock -n 9 || fail 'Gateway operation already active.'
[[ $(docker inspect -f '{{.State.Running}}' "$gw") = true ]] || fail 'Gateway unavailable.'
for host in "$user" "$admin"; do
  [[ $(getent ahostsv4 "$host" | awk '{print $1}' | sort -u) = 77.216.185.254 ]] || fail "DNS mismatch for $host"
done
gwtest(){ docker exec "$gw" nginx -t; }
reload(){ gwtest && docker exec "$gw" nginx -s reload; }
probe(){ curl --noproxy '*' -sS -o /dev/null --max-time 6 --resolve "$1:443:127.0.0.1" -w '%{http_code}' "https://$1/api/v1/auth/csrf"; }
gwtest
before=$(probe "$primary") || fail 'Existing site TLS is invalid.'
echo "Existing site HTTP $before"
conf=/root/cosmic-dev/deployment/nginx.staging.conf
base=/etc/letsencrypt/cftradex-gateway
root=$base/web
site=$base/api.inc
cert=/etc/letsencrypt/live/cftradex-api
hook=/etc/letsencrypt/renewal-hooks/deploy/70-cftradex-gateway
marker="    include $site;"
[[ $(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/etc/nginx/nginx.conf"}}{{.Source}}{{end}}{{end}}' "$gw") = "$conf" ]] || fail 'Unexpected gateway configuration mount.'
[[ $(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/etc/letsencrypt"}}{{.Source}}{{end}}{{end}}' "$gw") = /etc/letsencrypt ]] || fail 'Unexpected certificate mount.'
[[ -f $conf && ! -L $conf ]] || fail 'Expected a regular Nginx file.'
cmp -s "$conf" <(docker exec "$gw" cat /etc/nginx/nginx.conf) || fail 'Host and running config differ.'
if grep -Fqx "$marker" "$conf"; then
  echo "Managed include already present. No changes made."
  for h in "$user" "$admin"; do echo "$h HTTPS $(probe "$h")"; done
  exit 0
fi
if docker exec "$gw" nginx -T 2>/dev/null | grep -Ei 'server_name[^;]*cftradex[.]com' >/dev/null; then fail 'CF TradeX already configured.'; fi
for f in "$site" "$hook" "$base"; do
  [[ ! -e $f && ! -L $f ]] || fail "Inspect existing $f"
done
b=$(mktemp -d /root/cftradex-gateway.XXXXXXXX)
echo "Nginx backup: $b/original"
cp -p "$conf" "$b/original"
python3 -I - "$b/original" "$b/candidate" "$marker" <<'PY'
import re,sys
from pathlib import Path
src,dst,marker=sys.argv[1:]
s=Path(src).read_text()
# Keep all existing vhosts first, preserving the shared default.
clean=re.sub(r'#[^\n]*',lambda m:' '*len(m[0]),s)
blocks=list(re.finditer(r'(?m)^\s*http\s*\{',clean))
if len(blocks)!=1: raise SystemExit('No unique http block')
start=blocks[0].end()
depth=1
for i in range(start,len(clean)):
    depth+=(clean[i]=='{')-(clean[i]=='}')
    if not depth: break
else: raise SystemExit('No closing http brace')
if not re.search(r'server_name\s+dev-api[.]cosmicforge-healthnet[.]com\s*;',clean[start:i]):
    raise SystemExit('Unexpected http layout')
Path(dst).write_text(s[:i]+'\n'+marker+'\n'+s[i:])
PY
# Nginx is single-file bind-mounted. Write through the inode rather than rename.
changed=0
rollback(){
  rc=$?
  trap - EXIT INT TERM
  if (( rc != 0 )); then
    set +e
    if ((changed)); then
      if cmp -s "$conf" "$b/candidate"; then
        cat "$b/original" > "$conf" && reload || echo "CHECK GATEWAY: restore $b/original"
      else
        echo 'Concurrent edit detected. Preserving both files for review.'
        exit "$rc"
      fi
    fi
    if [[ -d $base ]]; then mv "$base" "$b/unused-site"; fi
    if [[ -f $hook ]] && cmp -s "$hook" "$b/hook"; then mv "$hook" "$b/unused-hook"; fi
    echo "Repair stopped. Original configuration: $b/original"
  fi
  exit "$rc"
}
trap rollback EXIT
trap 'exit 1' INT TERM
install -d -m 755 "$base" "$root" "$root/.well-known" "$root/.well-known/acme-challenge"
cat > "$b/http" <<'NGINX'
server {
    listen 80;
    server_name api.cftradex.com admin-api.cftradex.com;
    location ^~ /.well-known/acme-challenge/ {
        root /etc/letsencrypt/cftradex-gateway/web;
        default_type text/plain;
        try_files $uri =404;
    }
    location / { return 308 https://$host$request_uri; }
}
NGINX
install -m 644 "$b/http" "$site"
cmp -s "$b/original" "$conf" || fail 'Concurrent configuration change.'
changed=1
cat "$b/candidate" > "$conf" || { cat "$b/original" > "$conf"; exit 1; }
reload
challenge=$(openssl rand -hex 16)
file="$root/.well-known/acme-challenge/$challenge"
echo "$challenge" > "$file"
chmod 644 "$file"
for h in "$user" "$admin"; do
  for i in {1..10}; do
    reply=$(curl --noproxy '*' -s --max-time 3 --resolve "$h:80:127.0.0.1" "http://$h/.well-known/acme-challenge/$challenge" || true)
    [[ $reply = "$challenge" ]] && break
    sleep 1
  done
  [[ $reply = "$challenge" ]] || fail "ACME path failed: $h"
done
rm "$file"
if [[ ! -e $cert && ! -L $cert ]]; then
  certbot certonly --non-interactive --webroot -w "$root" --cert-name cftradex-api -d "$user" -d "$admin" --keep-until-expiring
fi
openssl x509 -in "$cert/fullchain.pem" -noout -checkend 86400
for h in "$user" "$admin"; do
  openssl x509 -in "$cert/fullchain.pem" -noout -checkhost "$h" | grep -F 'does match certificate' >/dev/null
done
cp "$b/http" "$b/https"
for h in "$user" "$admin"; do
  status=503
  if [[ $h = "$admin" ]]; then status=403; fi
  cat >> "$b/https" <<NGINX
server {
    listen 443 ssl;
    server_name $h;
    ssl_certificate $cert/fullchain.pem;
    ssl_certificate_key $cert/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    location / { return $status; }
}
NGINX
done
install -m 644 "$b/https" "$site"
reload
for i in {1..12}; do
  u=$(probe "$user" 2>/dev/null || true)
  a=$(probe "$admin" 2>/dev/null || true)
  if [[ $u = 503 && $a = 403 ]]; then break; fi
  sleep 1
done
[[ $u = 503 && $a = 403 ]] || fail "TLS validation failed: $u $a"
after=$(probe "$primary")
[[ $before = "$after" ]] || fail "Existing site status changed."
cat > "$b/hook" <<'HOOK'
#!/bin/sh
set -eu
[ "$RENEWED_LINEAGE" = /etc/letsencrypt/live/cftradex-api ] || exit 0
/usr/bin/docker exec cosmic_gateway_dev nginx -t
/usr/bin/docker exec cosmic_gateway_dev nginx -s reload
HOOK
install -m 750 "$b/hook" "$hook"
echo "HTTPS OK. User API $u (maintenance), admin API $a (closed), HealthNet unchanged $after"
openssl x509 -in "$cert/fullchain.pem" -noout -dates -ext subjectAltName
systemctl is-active certbot.timer || echo 'Confirm scheduled renewal separately.'
echo 'No bot restart, new public backend or trading change.'
