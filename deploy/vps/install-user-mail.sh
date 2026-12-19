#!/bin/bash
# One-time account mail installation on the CF TradeX VPS, from the operator's root terminal.
set -euo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C
cd /
[[ "$EUID" = 0 && "$(hostname -s)" = vmi3813065 && -r /dev/tty ]] || exit 1
lib=/usr/local/lib/cosmicforge-trading
file=/etc/cosmicforge-trading/secrets/user-mail.env
overlay="$lib/vps/compose.yml"
check() { echo "$1  $2" | sha256sum --status -c -; }
check 812fbf4d04c44800318615284accf0a74fa515912018ff803f0be7f1c39772b3 "$lib/vps/host-env.sh"
check 8d52e076331e301c6fbca44ed4342009e2d0d354f10ba161a6b9abe1f2ad906b "$lib/staging/lib.sh"
source "$lib/vps/host-env.sh"
source "$lib/staging/lib.sh"
initial=5338028289dfbe3e808fa98faeb502c919a059e9e2b5e3937ce310958a4d66ab
updated=6c894b75ffc9f03745aaa438cfece4ca94b24e3ef2094fc3aa42db405fd3237b
check "$initial" "$overlay" || check "$updated" "$overlay" || { echo "Unexpected host overlay"; exit 1; }
[[ ! -L "$overlay" && ! -L "$file" && ! -L "${file%/*}" && ! -e "$file" ]] || { echo "Check existing mail settings. No changes."; exit 1; }
[[ $(stat -c %u "${file%/*}") == 0 && -z $(find "${file%/*}" -maxdepth 0 -perm /022 -print) ]]
tag=$(cat "$STATE/current_tag")
[[ "$tag" =~ ^[0-9a-f]{40}$ ]] && vps_accepted "$tag" || exit 1
service=cosmicforge-trading-user-backend-1
[[ $(docker inspect -f '{{.Config.Image}} {{.State.Health.Status}}' "$service") = "cosmicforge/user-backend:$tag healthy" ]] || exit 1
tmp=$(mktemp -d /root/cf-mail.XXXXXXXX)
trap 'rm -f -- "$tmp/env"' EXIT
cp -p "$overlay" "$tmp/before"
if check "$initial" "$overlay"; then
  sed '/^  user-backend:$/a\    # Only the portal API handles account mail. Never inject this credential\n    # into the trading worker, migration job or the shared runtime volume.\n    env_file:\n      - path: /etc/cosmicforge-trading/secrets/user-mail.env\n        required: false' "$overlay" > "$tmp/next"
else
  cp "$overlay" "$tmp/next"
fi
check "$updated" "$tmp/next" || { echo "Overlay mismatch"; exit 1; }
python3 -I - "$tmp/env" <<'PY'
import os, getpass, re, smtplib, ssl, sys, warnings
warnings.simplefilter('error', getpass.GetPassWarning)
with open('/dev/tty','w') as tty:
    key=getpass.getpass('CF TradeX sending key (hidden): ',stream=tty).strip()
if not re.fullmatch(r're_[A-Za-z0-9_-]{12,200}',key):
    sys.exit('Expected a Resend API key. No changes.')
ctx=ssl.create_default_context()
for port in (587,465,2587):
    try:
        host='smtp.resend.com'
        connection=(smtplib.SMTP_SSL(host,port,timeout=8,context=ctx) if port==465
                    else smtplib.SMTP(host,port,timeout=8))
        with connection as smtp:
            if port!=465: smtp.starttls(context=ctx)
            smtp.login('resend',key)
        print('SMTP authentication passed on port',port)
        break
    except smtplib.SMTPAuthenticationError:
        sys.exit('Resend rejected this key. No changes.')
    except (OSError,smtplib.SMTPException) as exc:
        print('SMTP unavailable',port,type(exc).__name__)
else:
    port=None
    print('SMTP unavailable. HTTPS transport requires the new backend.')
with os.fdopen(os.open(sys.argv[1], os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),'w') as f:
    f.write(f'CFTRADEX_RESEND_API_KEY={key}\n')
    if port:
        f.write(f'SMTP_HOST=smtp.resend.com\nSMTP_PORT={port}\nSMTP_USER=resend\nSMTP_PASSWORD={key}\n')
        f.write('SMTP_FROM_EMAIL=noreply@cftradex.com\nSMTP_FROM_NAME=CF TradeX\nEMAIL_ENABLED=true\n')
PY
acquire_lock 'configure user mail'
changed=0
recreate=0
restart_api() {
  compose_at "$tag" up -d --no-deps --no-build --pull never --wait --wait-timeout 100 user-backend
}
cleanup_mail() {
  code=$?
  trap - EXIT INT TERM
  set +e
  if [[ $code != 0 && $changed = 1 ]]; then
    echo "Restoring the previous user API configuration."
    cp -p "$tmp/before" "$overlay"
    rm -f -- "$file"
    if [[ $recreate = 1 ]]; then restart_api || echo "Check user API health"; fi
  fi
  rm -f -- "$tmp/env"
  release_lock
  exit "$code"
}
trap cleanup_mail EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
[[ "$(cat "$STATE/current_tag")" = "$tag" && ! -e "$file" && ! -L "$file" ]]
cmp -s "$overlay" "$tmp/before"
changed=1
install -m 600 "$tmp/env" "$file"
install -m 644 "$tmp/next" "$overlay"
compose_at "$tag" config --format json | python3 -I -c '
import sys,json
services=json.load(sys.stdin)["services"]
keys={name for name,item in services.items() if item.get("environment",{}).get("CFTRADEX_RESEND_API_KEY")}
if keys!={"user-backend"} or not services["user-backend"]["environment"].get("DATABASE_URL"):
    sys.exit("Unexpected service wiring")
'
recreate=1
restart_api
docker exec "$service" python -c 'import os; assert os.environ.get("CFTRADEX_RESEND_API_KEY");print("User API mail key loaded")'
curl -fsS --noproxy '*' --max-time 10 --resolve api.cftradex.com:443:127.0.0.1 -H 'Origin: https://app.cftradex.com' https://api.cftradex.com/api/v1/auth/csrf >/dev/null
echo "User API healthy. Previous Compose file: $tmp/before"
