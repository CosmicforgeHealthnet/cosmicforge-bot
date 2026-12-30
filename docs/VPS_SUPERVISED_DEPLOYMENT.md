# CF TradeX supervised production deployment

This is a one-time handover of the existing Ubuntu VPS. Use the existing repository, project, PostgreSQL, runtime volume, revocation anchor, backups and SSH authorizations. Keep the repository private. No paid branch controls, required reviewers, approval jobs or additional deployment system are needed. Limit repository write access to trusted maintainers. Anyone able to change main can change its workflows and request environment credentials. Independent VPS checks constrain the release but cannot establish that the contents of main are trustworthy.

**Stop on any failed check.** These blocks assume PowerShell 7.4+ (`pwsh` on Windows), GitHub CLI, OpenSSH and an existing trusted administrative SSH session. Keep the PowerShell window open. Use a second window for the VPS. Run Linux sections in the same root Bash session unless indicated. Never paste secret material into chat, terminal history or logs. Do not use any command to submit, change or cancel orders.

## Run the read-only inventory first

Use an existing administrator session or the VPS provider console. The inventory never installs credentials, restarts services, changes a gateway, executes a migration or contacts a broker. The Git fetch below updates only repository objects and FETCH_HEAD. It runs under the existing read-only outbound identity. The audit prints statuses, the recorded revision and public fingerprints only. Never share raw logs, key data, env files or tokens.

Get the exact successful main push SHA and run ID from the Actions run. Compare the audit script digest to the trusted copy in that revision. Run this in the existing root Bash session.

```bash
(
  set -euo pipefail
  umask 077
  read -rp 'Verified main SHA: ' sha
  read -rp 'Successful main run ID: ' run
  read -rp 'Independent SHA256 of deploy/vps/audit-host.py: ' digest
  [[ "$sha" =~ ^[0-9a-f]{40}$ && "$run" =~ ^[1-9][0-9]{0,18}$ && "$digest" =~ ^[0-9a-f]{64}$ ]] || exit 1
  repo=/opt/cosmicforge-trading/repo
  git_cf() {
    runuser -u cftrading -- env GIT_SSH_COMMAND='ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=10' \
      git -c core.hooksPath=/dev/null -C "$repo" "$@"
  }
  git_cf fetch -q --no-tags --no-recurse-submodules git@github.com:CosmicforgeHealthnet/cosmicforge-bot.git refs/heads/main
  test "$(git_cf rev-parse --verify 'FETCH_HEAD^{commit}')" = "$sha"
  file=$(mktemp /root/cftradex-audit.XXXXXXXX)
  trap 'unlink "$file"' EXIT
  git_cf show "$sha:deploy/vps/audit-host.py" > "$file"
  printf '%s  %s\n' "$digest" "$file" | sha256sum --check --status
  python3 -I -B "$file" "$sha" "$run"
)
```

A missing check is never permission to replace a credential. Resolve REVIEW or UNAVAILABLE results only for the affected component. An older installation may lack the bundle and supervised service counts. The audit checks loopback sshd policy, standard Ubuntu sudo output and Docker settings. Confirm any source-specific SSH policy, the host fingerprint through an independent trusted channel, the actual venue protection and live runtime evidence separately. A verified Git fetch proves read access only. Do not copy its key into Actions. Check existing GitHub settings using section 1 before making changes.

## 1. Confirm the existing GitHub settings in PowerShell

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$Repo = 'CosmicforgeHealthnet/cosmicforge-bot'
$Vps = '77.216.185.254'
$EnvName = 'vps-production'
$DeployKey = Join-Path $HOME '.ssh/cftradex-actions'
$Pin = Join-Path $HOME '.ssh/cftradex-known-hosts'
$Revision = gh api "repos/$Repo/branches/main" --jq .commit.sha
if ($Revision -cnotmatch '^[a-f0-9]{40}$') { throw 'No main SHA' }
$Policy = gh api "repos/$Repo/environments/$EnvName" | ConvertFrom-Json
$Rules = gh api "repos/$Repo/environments/$EnvName/deployment-branch-policies" | ConvertFrom-Json
if (!$Policy.deployment_branch_policy.custom_branch_policies -or $Rules.total_count -ne 1 -or
    $Rules.branch_policies[0].name -cne 'main' -or $Rules.branch_policies[0].type -ne 'branch') { throw 'Check environment scope' }
function Get-TradeXVariable([string]$Name) {
    gh api "repos/$Repo/actions/variables/$Name" --jq .value
}
if ((Get-TradeXVariable VPS_HOST) -cne $Vps -or
    (Get-TradeXVariable VPS_AUTO_DEPLOY) -cne 'false' -or
    (Get-TradeXVariable CFTRADEX_PUBLISH_PORTALS) -cne 'false') { throw 'Unexpected deployment switches' }
$SecretNames = @(gh api --paginate "repos/$Repo/environments/$EnvName/secrets?per_page=100" --jq '.secrets[].name')
$RepoNames = @(gh api --paginate "repos/$Repo/actions/secrets?per_page=100" --jq '.secrets[].name')
$SecretNames | Where-Object { $_ -match '^(VPS_|CFTRADEX_)' }
$RepoNames | Where-Object { $_ -match '^(VPS_|CFTRADEX_)' }
$Run = gh run list -R $Repo -w ci.yml --branch main --event push --commit $Revision --limit 1 --json databaseId --jq '.[0].databaseId'
if (!$Run) { throw 'No main push CI' }
$Jobs = gh api "repos/$Repo/actions/runs/$Run/jobs?per_page=100" | ConvertFrom-Json
if ($Jobs.total_count -ne 10 -or @($Jobs.jobs | Where-Object conclusion -eq 'success').Count -ne 8 -or
    @($Jobs.jobs | Where-Object { $_.name -eq 'Deploy tested main revision to VPS' -and $_.conclusion -eq 'skipped' }).Count -ne 1 -or
    @($Jobs.jobs | Where-Object { $_.name -eq 'Publish accepted release to Vercel' -and $_.conclusion -eq 'skipped' }).Count -ne 1) { throw 'Inspect main CI before proceeding' }
"Main $Revision   CI $Run"
Test-Path -LiteralPath $DeployKey
```

The existing repository Deploy keys entry is the outbound read credential of `cftrading`. Leave it and all personal identities alone. The reverse connection uses `cfdeploy` only. If a valid private key exists only at repository scope, locate the original in secure storage before configuring environment scope. GitHub cannot export it. Resolve mismatched keys by comparing public fingerprints and ownership, never by overwriting them.

## 2. Inspect the VPS before generating anything

In the second PowerShell window, use the existing trusted admin connection. Do not accept an unknown host or change its fingerprint to make a connection succeed.

```powershell
ssh -o StrictHostKeyChecking=yes favour@77.216.185.254
```

```bash
sudo -i
```

```bash
set -euo pipefail
umask 077
read -rp 'Main SHA displayed by PowerShell: ' reviewed
read -rp 'Successful main CI run ID: ' ci_run
[[ "$reviewed" =~ ^[0-9a-f]{40}$ && "$ci_run" =~ ^[1-9][0-9]{0,18}$ ]] || exit 1
auth=/etc/ssh/authorized_keys/cfdeploy
if id cfdeploy >/dev/null 2>&1; then
  id cfdeploy
  sudo -l -U cfdeploy || true
  sshd -T -C user=cfdeploy,host=localhost,addr=127.0.0.1 |
    grep -E '^(forcecommand|authenticationmethods|disableforwarding|permittty|permituserrc|authorizedkeysfile) '
fi
if [ -e "$auth" ]; then
  stat -c '%U:%G %a %n' "$auth"
  ssh-keygen -lf "$auth" | awk '{print $2}'
else
  echo 'No dedicated authorized key at the expected location'
fi
ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub | awk '{print "Trusted host fingerprint",$2}'
if [ -s /etc/cosmicforge-trading/secrets/github_actions_reader ]; then echo 'Actions reader present'; fi
```

Compare the host fingerprint with the independent trusted VPS console or established, previously pinned admin session. Check any other existing `cfdeploy` authorizations before proceeding. An account with unrelated access, broad sudo or privileged group membership cannot be repurposed automatically. Skip generation and upload when the correct pair already exists.

## 3. Prepare only missing credentials in PowerShell

If the environment already has the private key and the VPS already has its authorized public key, skip directly to the host pin. If the private key is in secure storage, set `$DeployKey` to that existing dedicated file. Generate only if the account has no existing credential and the inventory shows none available for reuse. Never use your personal key. The new unattended key has no passphrase, so keep its private file in the user's protected SSH directory and encrypted storage.

```powershell
if (!(Test-Path -LiteralPath $DeployKey)) {
    if ($SecretNames -contains 'VPS_DEPLOY_KEY' -or $RepoNames -contains 'VPS_DEPLOY_KEY' -or
        (Test-Path -LiteralPath "$DeployKey.pub")) { throw 'Locate the original pair first' }
    if ((Read-Host 'Only if no suitable credential exists anywhere, type NEW') -cne 'NEW') { throw 'No key created' }
    ssh-keygen -t ed25519 -N '' -C cftradex-actions -f $DeployKey
}
ssh-keygen -y -f $DeployKey | ssh-keygen -lf -
```

Only when the server public key is missing, send the matching public half. The public file is created without overwriting an existing file. Check its fingerprint against the private-derived fingerprint above before installing.

```powershell
ssh-keygen -y -f $DeployKey | ssh -o StrictHostKeyChecking=yes "favour@$Vps" 'umask 077; set -C; tr -d "\r" > "$HOME/cf-vps-actions.pub"'
```

Always verify the host pin. This reads the public host key over the existing admin channel and compares its fingerprint with the trusted value from step 2. Only the single verified line will be used. No SSH trust-on-first-use is involved.

```powershell
$Trusted = (Read-Host 'Trusted VPS host SHA256 fingerprint').Trim()
$Public = ssh -o StrictHostKeyChecking=yes "favour@$Vps" 'cat /etc/ssh/ssh_host_ed25519_key.pub'
if ($Public -is [array] -or $Public -cnotmatch '^ssh-ed25519 ([A-Za-z0-9+/=]+)( |$)') { throw 'Unexpected host key' }
$Line = "$Vps ssh-ed25519 $($Matches[1])"
$Fingerprint = (($Line | ssh-keygen -lf -) -split '\s+')[1]
if ($Fingerprint -cne $Trusted) { throw 'Host fingerprint mismatch' }
if (Test-Path -LiteralPath $Pin) {
    if ([IO.File]::ReadAllText($Pin).Trim() -cne $Line) { throw 'Existing pin differs' }
} else {
    [IO.File]::WriteAllText($Pin, $Line + "`n", [Text.Encoding]::ASCII)
}
```

## 4. Install or update only the reviewed CF TradeX controls

Skip matching installed files. In the VPS root shell, verify the existing volumes and release, then fetch the tested main without switching the live checkout. Stop for unexpected mappings, extra trading workers or legacy VPS frontends. Do not run Compose down, prune, initialize a database or remove volumes.

```bash
set -euo pipefail
umask 077
repo=/opt/cosmicforge-trading/repo
state=/var/lib/cosmicforge-trading/deploy-state
bundle=/usr/local/lib/cosmicforge-trading
test -s "$state/current_tag"
test -s /etc/cosmicforge-trading/trading.env
test -s /etc/cosmicforge-trading/secrets/postgres_password
test -d /var/backups/cosmicforge-trading
test ! -d "$state/lock"
printf 'Existing release %s\n' "$(cat "$state/current_tag")"
docker volume inspect cosmicforge-trading_pg-data cosmicforge-trading_runtime-state cosmicforge-trading_golive-anchor --format '{{.Name}}'
pg=$(docker ps -q --filter label=com.docker.compose.project=cosmicforge-trading --filter label=com.docker.compose.service=postgres)
docker exec "$pg" psql -X -U cosmicforge -d cosmicforge -Atc 'SELECT max(version) FROM platform_schema_migrations;'
df -h /var/backups/cosmicforge-trading /var/lib/docker
docker ps --filter label=com.docker.compose.project=cosmicforge-trading \
  --format 'table {{.Names}}\t{{.Image}}\t{{.Ports}}'
test -z "$(docker ps -q --filter label=com.docker.compose.project=cosmicforge-trading --filter label=com.docker.compose.service=bot-trading-assigned)"
sudo -u cftrading env GIT_SSH_COMMAND='ssh -o BatchMode=yes -o StrictHostKeyChecking=yes' git -C "$repo" fetch --no-tags \
  git@github.com:CosmicforgeHealthnet/cosmicforge-bot.git refs/heads/main
revision=$(sudo -u cftrading git -C "$repo" rev-parse --verify 'FETCH_HEAD^{commit}')
test "$revision" = "$reviewed"
install -d -o root -g root -m 0755 "$bundle" "$bundle"/{containers,staging,vps}
for file in containers/backend.Dockerfile staging/{deploy,rollback,restore,lib}.sh \
    staging/{release_gate.py,docker-compose.staging.yml} \
    vps/{compose.yml,host-env.sh,verify-ci.py,nginx-common.inc,nginx-user.inc,nginx-admin.inc,nginx-zones.conf,sudoers,sshd.conf,request-release.sh,queue-release.sh,release.sh}; do
  sudo -u cftrading git -C "$repo" show "$revision:deploy/$file" > "$bundle/$file.new"
  case "$file" in vps/request-release.sh|vps/queue-release.sh|vps/release.sh) mode=0755 ;; *) mode=0644 ;; esac
  if ! cmp -s "$bundle/$file.new" "$bundle/$file" || [ "$(stat -c '%u:%g:0%a' "$bundle/$file")" != "0:0:$mode" ]; then
    install -o root -g root -m "$mode" "$bundle/$file.new" "$bundle/$file"
  fi
  rm "$bundle/$file.new"
done
chown root:root /var/lib/cosmicforge-trading "$state"
chmod 0700 /var/lib/cosmicforge-trading "$state"

if ! getent passwd cfdeploy >/dev/null; then
  useradd --system --no-create-home --home-dir /nonexistent --shell /bin/sh cfdeploy
fi
id cfdeploy
if id -nG cfdeploy | grep -Eq '(^| )(docker|sudo|root|lxd|disk)( |$)'; then echo 'Privileged group present'; exit 1; fi
test "$(id -u cfdeploy)" -ne 0
test ! -L "$auth"
if [ ! -e "$auth" ]; then
  pub=/home/favour/cf-vps-actions.pub
  test -s "$pub" && test ! -L "$pub" || exit 1
  test -d /etc/ssh/authorized_keys || install -d -o root -g root -m 0755 /etc/ssh/authorized_keys
  tmp=$(mktemp /etc/ssh/authorized_keys/.cfdeploy.XXXXXXXX)
  # Accept a single Ed25519 public key. Discard its comment and reject key options.
  awk 'NR!=1 || $1!="ssh-ed25519" || $2!~/^[A-Za-z0-9+\/=]+$/ {exit 1}
       {print "restrict",$1,$2} END {if(NR!=1)exit 1}' "$pub" > "$tmp"
  read -rp 'Expected original public fingerprint (SHA256:...): ' expected
  test -n "$expected"
  test "$expected" = "$(ssh-keygen -lf "$tmp" | awk '{print $2}')"
  chmod 0644 "$tmp"
  ln -T "$tmp" "$auth"
  unlink "$tmp"
fi
test "$(stat -c '%u' "$auth")" = 0
test "$(stat -c '%u' /etc/ssh/authorized_keys)" = 0
test -z "$(find "$auth" /etc/ssh/authorized_keys -maxdepth 0 -perm /022 -print)"
test "$(ssh-keygen -lf "$auth" | wc -l)" -eq 1
ssh-keygen -lf "$auth" | awk '{print $2}'
saved=$(mktemp -d "$state/access-before.XXXXXXXX")
for f in /etc/sudoers.d/cosmicforge-trading-ci /etc/ssh/sshd_config.d/90-cosmicforge-trading-ci.conf; do
  test ! -L "$f"
  if [ -e "$f" ]; then cp -p "$f" "$saved/"; fi
done
visudo -cf "$bundle/vps/sudoers"
install -o root -g root -m 0440 "$bundle/vps/sudoers" /etc/sudoers.d/cosmicforge-trading-ci
visudo -c
install -o root -g root -m 0644 "$bundle/vps/sshd.conf" /etc/ssh/sshd_config.d/90-cosmicforge-trading-ci.conf
sshd -t
effective=$(sshd -T -C user=cfdeploy,host=localhost,addr=127.0.0.1)
for rule in 'authenticationmethods publickey' 'disableforwarding yes' 'permittty no' 'permituserrc no' \
  'authorizedkeysfile /etc/ssh/authorized_keys/%u' 'forcecommand /usr/local/lib/cosmicforge-trading/vps/request-release.sh'; do
  grep -Fx "$rule" <<< "$effective"
done
sudo -l -U cfdeploy
```

Check the sudo listing for the sole no-argument queue script and no shell, Docker or other sudo rights. Check the key belongs only to this automation. Confirm no other SSH key source, certificate or source-address Match rule overrides the restriction. Preserve existing stronger restrictions. The dedicated access files must belong to this integration. The block saves their previous versions in the root-only state directory. If validation fails restore only the changed files, validate again and leave the existing admin session open.

```bash
sshd -t && systemctl reload ssh
```

## 5. Verify the independent Actions reader on the VPS

Use a repository-specific fine-grained token with Actions read access. Retain the installed reader if valid. This check calls both read endpoints against the successful main run. It cannot authorize or queue a deployment.

```bash
reader=/etc/cosmicforge-trading/secrets/github_actions_reader
test ! -L "$reader"
if [ ! -e "$reader" ]; then
  read -rsp 'Repository Actions read-only token: ' token
  printf '\n'
  test -n "$token"
  (umask 077; set -C; printf '%s\n' "$token" > "$reader")
  unset token
fi
test -s "$reader"
chown root:root "$reader"
chmod 0600 "$reader"
python3 -I - "$bundle" "$ci_run" "$reviewed" <<'PYTHON'
import json, runpy, sys
from urllib.request import Request, urlopen
bundle, run_id, sha = sys.argv[1:]
ci = runpy.run_path(bundle + "/vps/verify-ci.py")
def get(path):
    req = Request(f"https://api.github.com/repos/{ci['REPO']}/actions/runs/{run_id}{path}")
    req.add_unredirected_header("Authorization", "Bearer " + ci["TOKEN_FILE"].read_text().strip())
    with urlopen(req, timeout=15) as result:
        return json.load(result)
run = get("")
assert run["head_branch"] == "main" and run["head_sha"] == sha
assert run["repository"]["full_name"] == ci["REPO"] == run["head_repository"]["full_name"]
assert run["path"] == ".github/workflows/ci.yml" and run["event"] == "push"
assert run["id"] == int(run_id) and run["conclusion"] == "success"
jobs = get("/jobs?filter=latest&per_page=100")["jobs"]
assert ci["REQUIRED_JOBS"] <= {j["name"] for j in jobs if j["run_id"] == int(run_id)
                              and j["head_sha"] == sha and j["conclusion"] == "success"}
print("Reader verified for eight jobs on", sha)
PYTHON
```

Retain existing credentials, database URLs, broker configuration and risk parameters. Ensure the platform URL targets the existing `postgres:5432/cosmicforge`. Confirm the portal signing and encryption secrets already match the stored data. Inspect only the five non-secret portal settings below and correct any mismatch in place with `sudoedit /etc/cosmicforge-trading/trading.env`. The overlay pins these settings.

```dotenv
FRONTEND_URL=https://app.cftradex.com
CORS_ALLOWED_ORIGINS=https://app.cftradex.com,https://admin.cftradex.com
ADMIN_CORS_ORIGINS=https://admin.cftradex.com
AUTH_COOKIE_SAMESITE=strict
AUTH_COOKIE_DOMAIN=
```

## 6. Set only missing environment secrets and verify Actions authentication

Use the original PowerShell window. If either secret already exists, the corresponding write is skipped. When supplying a private key, verify the local fingerprint against the one on the VPS. The credential flows through standard input. Never pass it on the command line. The key must be usable by OpenSSH in batch mode. A mismatched or unavailable original requires investigation, not automatic rotation.

```powershell
$SecretNames = @(gh api --paginate "repos/$Repo/environments/$EnvName/secrets?per_page=100" --jq '.secrets[].name')
if ($SecretNames -notcontains 'VPS_DEPLOY_KEY') {
    $Expected = (Read-Host 'Authorized cfdeploy SHA256 fingerprint').Trim()
    $Local = ((ssh-keygen -y -f $DeployKey | ssh-keygen -lf -) -split '\s+')[1]
    if (!$Expected -or $Local -cne $Expected) { throw 'Deployment key mismatch' }
    $Proc = [Diagnostics.ProcessStartInfo]::new('gh')
    $Proc.UseShellExecute = $false
    $Proc.RedirectStandardInput = $true
    foreach ($Arg in @('secret','set','VPS_DEPLOY_KEY','-R',$Repo,'--env',$EnvName)) { $Proc.ArgumentList.Add($Arg) }
    $File = [IO.File]::OpenRead($DeployKey)
    try {
        $Writer = [Diagnostics.Process]::Start($Proc)
        try { $File.CopyTo($Writer.StandardInput.BaseStream) } finally { $Writer.StandardInput.Close() }
        $Writer.WaitForExit()
        if ($Writer.ExitCode) { throw 'Secret upload failed' }
    } finally { $File.Dispose() }
}
if ($SecretNames -notcontains 'VPS_KNOWN_HOSTS') {
    if ([IO.File]::ReadAllText($Pin).Trim() -cne $Line) { throw 'Host pin changed' }
    $Line | gh secret set VPS_KNOWN_HOSTS -R $Repo --env $EnvName
}
function Invoke-TradeXRun([string]$Workflow) {
    if ((gh api "repos/$Repo/branches/main" --jq .commit.sha) -cne $Revision) { throw 'Main changed' }
    $Since = [DateTime]::UtcNow.AddSeconds(-3)
    gh workflow run $Workflow -R $Repo --ref main
    for ($i=0; $i -lt 30; $i++) {
        Start-Sleep 4
        $Runs = gh run list -R $Repo -w $Workflow --branch main --event workflow_dispatch --commit $Revision --json databaseId,createdAt | ConvertFrom-Json
        $New = @($Runs | Where-Object { $_ -and ([DateTimeOffset]$_.createdAt).UtcDateTime -ge $Since })
        if ($New.Count -gt 1) { throw 'Multiple runs, inspect Actions' }
        if ($New.Count -eq 1) {
            $script:LastTradeXRun = $New[0].databaseId
            gh run watch $script:LastTradeXRun -R $Repo --exit-status --interval 30
            return
        }
    }
    throw 'Check Actions dispatch history before retrying'
}
if ((Get-TradeXVariable VPS_AUTO_DEPLOY) -cne 'false') { throw 'Keep deployment disabled' }
Invoke-TradeXRun 'verify-vps-access.yml'
$Probe = gh api "repos/$Repo/actions/runs/$LastTradeXRun/jobs" | ConvertFrom-Json
if ($Probe.total_count -ne 1 -or $Probe.jobs[0].conclusion -ne 'success') { throw 'SSH probe did not pass' }
```

The manual workflow uses the same restricted identity and host pin as CI. It expects exactly `cfdeploy-restricted-v1` from the harmless handshake and exit 2 for an ordinary command. No deployment, sudo invocation, checkout or trading occurs. Do not retry a host mismatch with verification disabled.

## 7. Automatic first deployment for an empty paper installation

Skip the manual record below if the existing paper worker has no broker history. The host checks both order switches, legacy exchange settings, the running worker’s SQLite account, credential and audit tables and PostgreSQL account and order records. It repeats these read-only checks after building and just before stopping the worker. An empty installation requires no input, timestamp or per-commit confirmation. The check never writes a review file, connects to a broker or enables trading. Later releases from an accepted baseline continue automatically.

### Only for a connected installation or inconclusive evidence

An unavailable database or unexpected configuration cannot prove emptiness. Investigate the reported condition first. If accounts or exposure may exist, follow the independent verification procedure below.

Use the venue's own read-only records for every account. Check open positions, pending orders and conditional orders. Verify independent venue-side coverage of existing and possible exposure. If the bot is needed to maintain protection, new unprotected exposure is possible, or the evidence is uncertain, stop here. The following record attests to that verification. It expires in one hour, is bound to the exact transition and is checked again before the swap. Recheck before recreating an expired record. Run in the VPS root shell after verification.

```bash
set -euo pipefail
state=/var/lib/cosmicforge-trading/deploy-state
test "$revision" = "$reviewed"
read -rp 'Verified venue outcome (NO_EXPOSURE or VENUE_PROTECTED): ' outcome
[[ "$outcome" =~ ^(NO_EXPOSURE|VENUE_PROTECTED)$ ]] || exit 1
test ! -d "$state/lock"
review=$(mktemp "$state/.venue-review.XXXXXXXX")
printf '%s %s %s %s\n' "$(cat "$state/current_tag")" "$revision" "$outcome" "$(date -u +%s)" > "$review"
mv -T "$review" "$state/venue-review"
```

## 8. Start the first release from PowerShell

Confirm the eight green checks, main-only environment, matched image controls, free disk for builds and backups, and a healthy existing database. Prevent conflicting main pushes during this one-time transition. Only installations requiring the manual fallback need a current venue record.

If the CI jobs already passed and only the deployment job failed, retain the exact main revision and rerun that job only. Use its job ID and `gh run rerun <run-id> --job <job-id>`. Only for the manual fallback, recheck venue exposure immediately before recording a fresh decision for the actual serving revision and exact target. A different target requires a new venue review even if the old record is younger than an hour. If the record expires before the swap, let the release fail closed. Wait for the unit and lock to clear, repeat the venue review and retry the deployment job. Never retimestamp an earlier decision.

```powershell
if ($Probe.total_count -ne 1 -or $Probe.jobs[0].conclusion -ne 'success' -or
    (Get-TradeXVariable CFTRADEX_PUBLISH_PORTALS) -cne 'false' -or
    (gh api "repos/$Repo/branches/main" --jq .commit.sha) -cne $Revision) { throw 'Preconditions changed' }
function Start-TradeXRelease {
    Invoke-TradeXRun 'ci.yml'
    $Actual = gh api "repos/$Repo/actions/runs/$LastTradeXRun/jobs?per_page=100" | ConvertFrom-Json
    if ($Actual.total_count -ne 10 -or @($Actual.jobs | Where-Object { $_.head_sha -cne $Revision }).Count -or
        @($Actual.jobs | Where-Object conclusion -eq 'success').Count -ne 9 -or
        @($Actual.jobs | Where-Object { $_.name -eq 'Publish accepted release to Vercel' -and $_.conclusion -eq 'skipped' }).Count -ne 1) {
        throw 'Require nine successful jobs and the deliberately skipped publication job on the tested revision'
    }
    "Verified https://github.com/$Repo/actions/runs/$LastTradeXRun"
}
gh variable set VPS_AUTO_DEPLOY --body true -R $Repo
try { Start-TradeXRelease } catch {
    gh variable set VPS_AUTO_DEPLOY --body false -R $Repo
    throw
}
```

A disconnected client or canceled job may leave an active systemd release. Never force-remove its lock. Check the service and history before any retry. Future main pushes and main dispatches use the exact passing commit. Concurrent requests serialize in Actions and on the host. Superseded commits are refused.

## 9. Verify the backend on the VPS before enabling API routing

```bash
source /usr/local/lib/cosmicforge-trading/vps/host-env.sh
source /usr/local/lib/cosmicforge-trading/staging/lib.sh
test "$revision" = "$reviewed"
test "$(cat "$DEPLOY_STATE_DIR/current_tag")" = "$revision"
python3 - "$DEPLOY_STATE_DIR/last_result.json" "$revision" <<'PYTHON'
import json,sys
r=json.load(open(sys.argv[1]))
assert r['status']=='DEPLOYED' and r['serving_tag']==sys.argv[2] and r['to_tag']==sys.argv[2]
assert json.loads(r['detail'].removeprefix('verdict '))['verdict']=='READY'
print('DEPLOYED and READY',r['serving_tag'])
PYTHON
compose_at "$revision" exec -T postgres psql -X -U cosmicforge -d cosmicforge -Atc 'SELECT max(version) FROM platform_schema_migrations;'
sums=$(ls -1t "$DEPLOY_STATE_DIR"/backup-*.sha256 | sed -n '1p')
(cd "$DEPLOY_BACKUP_DIR" && sha256sum --check "$sums")
dump=$(awk 'NR==1 {print $2}' "$sums")
[[ "$dump" =~ ^platform-[A-Za-z0-9_-]+[.]dump$ ]] || exit 1
compose_at "$revision" exec -T postgres pg_restore --exit-on-error --file=/dev/null < "$DEPLOY_BACKUP_DIR/$dump"
compose_at "$revision" exec -T bot-trading python -I - <<'PYTHON'
import gzip, hashlib, json
from pathlib import Path
manifest=max(Path("/var/lib/cosmicforge/backups").glob("*.gz.json"),key=lambda f:f.stat().st_mtime)
info=json.loads(manifest.read_text())
archive=manifest.with_suffix("")
assert info["file"]==archive.name and info["quick_check"]=="ok"
with archive.open("rb") as f:
    assert hashlib.file_digest(f,"sha256").hexdigest()==info["sha256"]
with gzip.open(archive) as f:
    assert f.read(16)==b"SQLite format 3\x00"
    while f.read(1024*1024): pass
print("SQLite archive verified", info["created_at"])
PYTHON
compose_at "$revision" exec -T ops-tick python -m app.ops.alerting --check-tick --max-tick-age 300
compose_at "$revision" ps
compose_at "$revision" exec -T healthcheck python scripts/vps_health_check.py \
  --url http://bot-trading:8000 --acceptance --expect-revision "$revision" --json
curl -fsS -o /dev/null http://127.0.0.1:18000/health
curl -fsS -o /dev/null http://127.0.0.1:18100/health
```

Match backup timestamps to the deployment window. Retain the source dumps. Inventory existing scheduled and off-site backups with `systemctl list-timers --all 'cosmicforge*backup*'`. Verify recovery on an isolated target under the existing recovery policy. Do not start a second scheduler or point a restore at production.

The dead-man check confirms recent worker activity. Check the last operations summary for unresolved critical alerts and an unassigned on-call rotation separately.

```bash
compose_at "$revision" logs --no-log-prefix --no-color --tail 100 ops-tick | python3 -c '
import sys,json
ticks=[]
for line in sys.stdin:
    try: tick=json.loads(line)
    except ValueError: continue
    if isinstance(tick,dict) and "health_status" in tick: ticks.append(tick)
if not ticks: sys.exit("No operations summary")
t=ticks[-1]
print({key:t.get(key) for key in ["health_status","owner_required","evaluators"]})
if t.get("owner_required") or t.get("health_status") == "CRITICAL" or t.get("evaluator_errors"):
    sys.exit("Check on-call ownership and critical findings before certification")
'
```

If ownership is missing, have the designated administrator assign the actual on-call rotations in the operations console and confirm alert delivery before certification. Leave alerts open until resolved.

Require `DEPLOYED` and `HEALTHY`, with the release verdict `READY`. Require the actual revision, one supervised trading process with a held lease and advancing scheduler cycles, two API replicas, both portals' backends, database connectivity, fresh read-only reconciliation for every existing account, market collection, disk headroom and recent operations ticks. Require `BROKER_MUTATIONS_DISABLED=true`, `DEMO_ORDER_SUBMISSION_ENABLED=false` and `LIVE_ORDER_SUBMISSION_ENABLED=false` in the effective health report (the latter two appear as demo and live gates). All broker mutations remain blocked during acceptance. PostgreSQL and the trading process have no published ports.

## 10. Enable the two API routes on the existing gateway

First identify the actual listeners and check for API hostname definitions. These commands print listeners and only Nginx server-name declarations.

```bash
ss -ltnp '( sport = :80 or sport = :443 )'
docker ps --filter label=com.docker.compose.project=cosmicforge-trading --format 'table {{.Names}}\t{{.Ports}}'
if command -v nginx >/dev/null; then
  nginx -T 2>/dev/null | awk '$1 == "server_name" && /api[.]cftradex[.]com/ {print}'
fi
```

For host Nginx, first install the shared route fragments and set the approved admin ACL. For another gateway, use its existing certificate manager and apply the same route rules. The user API upstream is `127.0.0.1:18000`. The admin host uses the same upstream for portal routes and maps `/admin-api/api/admin/` to `http://127.0.0.1:18100/api/admin/`. A container gateway needs its existing trusted route to those host loopback upstreams. The repository fragments specify ACLs, SSE, upload limits and route rules.

```bash
set -euo pipefail
systemctl is-active --quiet nginx
nginx -t
nginx_backup=$(mktemp -d "$state/nginx-before.XXXXXXXX")
for candidate in /etc/nginx/cosmicforge-trading /etc/nginx/conf.d/cosmicforge-trading-zones.conf; do
  if [ -e "$candidate" ]; then cp -a "$candidate" "$nginx_backup/"; fi
done
install -d -m 0755 /etc/nginx/cosmicforge-trading
for component in common user admin; do
  install -m 0644 "/usr/local/lib/cosmicforge-trading/vps/nginx-$component.inc" \
    "/etc/nginx/cosmicforge-trading/$component.inc"
done
install -m 0644 /usr/local/lib/cosmicforge-trading/vps/nginx-zones.conf \
  /etc/nginx/conf.d/cosmicforge-trading-zones.conf
if [ ! -e /etc/nginx/cosmicforge-trading/admin-allowlist.inc ]; then
  printf 'deny all;\n' > /etc/nginx/cosmicforge-trading/admin-allowlist.inc
fi
sudoedit /etc/nginx/cosmicforge-trading/admin-allowlist.inc
grep -Eq '^[[:space:]]*allow[[:space:]]' /etc/nginx/cosmicforge-trading/admin-allowlist.inc
if grep -Eq '^[[:space:]]*allow[[:space:]]+(all|0[.]0[.]0[.]0/0|::/0)[[:space:]]*;' /etc/nginx/cosmicforge-trading/admin-allowlist.inc; then
  echo 'Replace the broad admin allow rule with the approved CIDRs.'
  exit 1
fi
grep -Eq '^[[:space:]]*deny[[:space:]]+all[[:space:]]*;' /etc/nginx/cosmicforge-trading/admin-allowlist.inc
```

Find any existing explicit API virtual hosts, together with the filenames that declare them.

```bash
nginx -T 2>/dev/null | awk '
  /^# configuration file / {file=$0}
  $1 == "server_name" && /api[.]cftradex[.]com/ {print file; print}
'
```

**When the host already defines one or both API names:** copy each affected file to the root-only backup directory with `cp -a --parents "$file" "$nginx_backup/"` after setting `file` to its actual path. Use `sudoedit` on the reported file. Keep its existing TLS certificate if it covers that hostname and remains valid. In each dedicated HTTPS server block replace only the existing proxy route locations with the applicable include. If the names share a server block, give each hostname its own HTTPS server block with its existing TLS settings. Preserve unrelated names and all global listeners.

| Dedicated HTTPS server name | Include |
| --- | --- |
| `api.cftradex.com` | `include /etc/nginx/cosmicforge-trading/user.inc;` |
| `admin-api.cftradex.com` | `include /etc/nginx/cosmicforge-trading/admin.inc;` |

After those edits, run `sudo nginx -t && sudo systemctl reload nginx`, then proceed to the live checks. Use the existing ACME or certificate manager if either name lacks a valid certificate.

**When neither hostname has an explicit vhost:** on host Nginx using the existing Certbot Nginx authenticator, run this dedicated dual-host setup. If certificates already exist for these names, skip issuance and use their actual file paths. If the certificate manager is different, use its existing renewal path. Do not edit the apex or other domains.

```bash
set -euo pipefail
command -v certbot >/dev/null
if nginx -T 2>/dev/null | awk '$1 == "server_name" && /api[.]cftradex[.]com/ {found=1} END {exit !found}'; then
  echo 'Use the existing-vhost instructions above.'
  exit 1
fi
certbot certonly --nginx --keep-until-expiring --cert-name cftradex-api \
  -d api.cftradex.com -d admin-api.cftradex.com

vhost=/etc/nginx/sites-available/cftradex-api.conf
enabled=/etc/nginx/sites-enabled/cftradex-api.conf
if [ -e "$vhost" ] || [ -L "$vhost" ] || [ -e "$enabled" ] || [ -L "$enabled" ]; then
  echo 'The CF TradeX vhost file already exists. Review it before updating the gateway.'
  exit 1
fi
cat > "$vhost" <<'NGINX'
server {
    listen 80;
    server_name api.cftradex.com admin-api.cftradex.com;
    return 308 https://$host$request_uri;
}
server {
    listen 443 ssl;
    server_name api.cftradex.com;
    ssl_certificate /etc/letsencrypt/live/cftradex-api/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/cftradex-api/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    include /etc/nginx/cosmicforge-trading/user.inc;
}
server {
    listen 443 ssl;
    server_name admin-api.cftradex.com;
    ssl_certificate /etc/letsencrypt/live/cftradex-api/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/cftradex-api/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    include /etc/nginx/cosmicforge-trading/admin.inc;
}
NGINX
chmod 0644 "$vhost"
ln -s "$vhost" "$enabled"
if ! nginx -t || ! systemctl reload nginx; then
  unlink "$enabled"
  echo 'CF TradeX vhosts were not enabled. The existing gateway configuration was retained.'
  exit 1
fi
```

Put approved office or VPN CIDRs as `allow CIDR;` lines before `deny all;`. Use the real client address at the gateway. If a trusted proxy terminates traffic upstream, confirm its existing verified-client-IP configuration before relying on the ACL.

**Existing CF TradeX shared container gateway: location-independent admin access.** The manually provisioned ACL above is a fail-closed bootstrap for generic host-Nginx installations. On the existing production shared container gateway, the signed release helper now migrates the recognized inline admin ACL after confirming mandatory production MFA in both running API services. It leaves the separate origins, TLS, private relays, auth rate limits, admin sessions and all broker mutation switches unchanged. It validates Nginx, tests the actual login route without credentials, verifies anonymous dashboard rejection and restores the original include if any probe fails. Do not copy the migration to an unrecognized gateway or edit an unrelated vhost. The root-owned backup retains the original policy for operator recovery. Admin accounts must already be enrolled in authenticator MFA or complete the existing operator-issued one-time enrollment bootstrap process; no password-only session is permitted.

## 11. Check the live gateway and publish through CI

For the location-independent CF TradeX gateway, run `python3 -I deploy/vps/publish_portals.py --check-public` and `python3 -I deploy/vps/publish_portals.py --check-admin` from the exact checkout on any network. Neither mode publishes, submits credentials or needs a Vercel token. The public check fetches the served JavaScript, validates production API addresses, then verifies unauthenticated gateway behavior for both portals. The admin check confirms CSRF, login POST preflight and credentialless rejection, CORS and anonymous session and dashboard rejection. Successful deployment and promotion automatically repeat these checks. If either portal has never been published, validate the API checks below before first publication. Test authorized sessions and MFA separately.

Run the admin checks from an independent network. An intentionally restricted legacy bootstrap gateway will fail the positive admin checks until the reviewed migration is applied.

```bash
preflight() {
  curl -sS -D - -o /dev/null -X OPTIONS "$1" \
    -H "Origin: $2" -H 'Access-Control-Request-Method: GET' \
    -H 'Access-Control-Request-Headers: content-type'
}
preflight https://api.cftradex.com/api/v1/auth/csrf https://app.cftradex.com
preflight https://admin-api.cftradex.com/api/v1/admin-auth/csrf https://admin.cftradex.com
preflight https://admin-api.cftradex.com/admin-api/api/admin/dashboard/stats https://admin.cftradex.com
preflight https://api.cftradex.com/api/v1/auth/csrf https://admin.cftradex.com
curl -sS -o /dev/null -w '%{http_code}\n' https://api.cftradex.com/api/v1/admin-auth/login
```

Require the exact allowed origin and `Access-Control-Allow-Credentials: true` on each allowed preflight, no allowed-origin response for the unrelated origin, and 404 on the user host's admin route. Location-independent admin access must not return 403 solely due to the client's network.

Verify anonymous CSRF responses and protected dashboard rejection from any network.

```bash
curl -fsS -H 'Origin: https://app.cftradex.com' https://api.cftradex.com/api/v1/auth/csrf | jq -e '. == {"csrf_token":null}'
curl -fsS -H 'Origin: https://admin.cftradex.com' https://admin-api.cftradex.com/api/v1/admin-auth/csrf | jq -e '. == {"csrf_token":null}'
test "$(curl -sS -o /dev/null -w '%{http_code}' https://admin-api.cftradex.com/admin-api/api/admin/dashboard/stats)" = 401
```

### Release the website and portals together

The separate `Publish accepted release to Vercel` job depends on successful `Deploy tested main revision to VPS`. A publication failure does not invalidate completed VPS acceptance. After resolving a publication-only failure, retry only the publication job for the same current main SHA. Keep the existing production environment and its secret binding `CFTRADEX_VERCEL_TOKEN`. An inability to list secrets does not establish that one is missing. The protected job needs Vercel team access to read project settings, stage and inspect deployments, and promote the accepted SHA on all three projects. First use also requires creation and configuration of `cosmicforge-bot-website`, GitHub installation access to this repository, and permission to attach the apex and www domains. Never print secret values or provide a Vercel token to the build.

Include the reviewed VPS Compose overlay and Nginx origin map in the host cutover above. The release service compares the overlay byte for byte with the approved host copy. Check that the gateway accepts a credentialless GET to /public/pricing and a JSON POST preflight to /public/session from https://cftradex.com. It must reject that origin on /api/v1/auth/csrf and reject https://www.cftradex.com on /public/pricing. Keep the admin authentication realm, MFA, rate limits, origin boundaries and all broker mutation gates unchanged.

After approval, the existing `VPS_AUTO_DEPLOY` and `CFTRADEX_PUBLISH_PORTALS` switches must both be true for automatic publication. Only successful CI for current main followed by protected VPS acceptance can publish. Keep Git builds ignored and automatic domain assignment disabled. The website project is located by team and name, then checked against the GitHub repository ID, branch and root directory. Domain conflicts or pending verification block promotion. Resolve any DNS challenge with the domain owner. Never force a transfer.

Check the Actions log for all three verified aliases. Promotions are sequential, so inspect all three if one fails. The apex must serve its canonical HTML and www must return 308 to the apex with the same path and query. The user portal redirects its root to /dashboard. Confirm sign-in, user refresh, admin MFA and dashboard requests from the custom domains with existing test accounts. Use a trusted account and verify session cookies are `Secure`, `HttpOnly` and `SameSite=Strict`. Keep tokens and cookie values out of the acceptance transcript.

Verify both TLS names and chains with ordinary certificate validation, then check session expiry, rate limits and authorization boundaries without submitting orders. Check live registration only with an authorized mailbox and existing service policy. Check session refresh, expiration and logout, a rejected request without CSRF, a user denied on the admin dashboard, a valid MFA challenge, rejected session reuse and alert delivery. Stop if unrelated traffic appears. Never test cancellation or flattening during acceptance.

## 12. Recovery

Pause both switches in PowerShell during an incident. This does not cancel an active host unit.

```powershell
gh variable set CFTRADEX_PUBLISH_PORTALS --body false -R $Repo
gh variable set VPS_AUTO_DEPLOY --body false -R $Repo
```

Use the existing rollback command only with a previously accepted supervised SHA.

```bash
source /usr/local/lib/cosmicforge-trading/vps/host-env.sh
cat "$DEPLOY_STATE_DIR/vps-accepted-tags"
read -rp 'Previously accepted full SHA: ' target
[[ "$target" =~ ^[0-9a-f]{40}$ ]] && grep -Fxq "$target" "$DEPLOY_STATE_DIR/vps-accepted-tags" || exit 1
bash /usr/local/lib/cosmicforge-trading/staging/rollback.sh "$target"
```

The first failed cutover has no supervised rollback target. In that case the launcher stops the application stack and retains the database, backups, images and history. DEMO activation remains separate from this work. LIVE submission stays closed.

After installing the reviewed launcher bundle for this revision, a failed release returns one `CFTRADEX_RELEASE_DIAGNOSTIC` code in the Actions deployment step. `VENUE_REVIEW_REVISION_MISMATCH` identifies a different serving-to-target pair. `VENUE_REVIEW_EXPIRED` identifies a review older than one hour. `MAIN_REVISION_MISMATCH` identifies a superseded commit. `HOST_BUNDLE` identifies failure while checking the reviewed host files. The code names the last check or known outcome and does not replace the operator's journal or acceptance verdict. Raw logs remain root-only. The launcher retains its original exit status and restricted SSH command.

Inspect `last_result.json`, `history.jsonl`, `rollback-mode`, `drain-*.jsonl`, `verdict-*.json` and `health-check-*.json` under the root-only deployment state. Check the host unit with `systemctl status "cosmicforge-release-$revision.service"` while active and `journalctl -u "cosmicforge-release-$revision.service" --no-pager -n 100` on the host. Do not share raw logs. Preserve backups, old images, volumes, the SQLite runtime database and the revocation anchor. A later failed swap automatically tries the previous supervised, schema-compatible image set. A stale release, missing prerequisites or incompatible upgrade must stop before swapping. Treat `REJECTED_NO_SAFE_BASELINE` and `ROLLBACK_FAILED` as incidents. Do not restart the old unsealed process. Investigate and deploy a corrected tested descendant.

Manual rollback requires a retained accepted image set and compatible schema. Re-run the internal and gateway checks and verify the corresponding prior Vercel aliases if applicable. Never automate a destructive database restore. The separate `deploy/staging/restore.sh` requires explicit disaster-recovery authorization, a verified checksum and an accepted target. It replaces PostgreSQL data and does not restore the runtime database or its revocation anchor. Reconcile independently before any later trading activation.

## 13. Platform readiness and trading activation

The signed release gate verifies the expected image revision, worker role, supervisor, fresh runtime lease,
completed broker cycle, production database role and free space, market-data collection, decision freshness,
and authenticated emergency route. The release controller also verifies running image IDs, API-tier
reachability, schema compatibility and verified rollback inputs. The healthcheck container probes the
trading worker over Docker DNS, including when a retained image is rolled back.

Read account reconciliation, ownership, authorization, risk and protection separately. A healthy release
can have zero connected accounts. A failed account observation remains visible in operations diagnostics
and the account cannot use that observation to submit new orders. Unknown submissions and protection
require broker read-back. Keep administrator review open for unmanaged exposure or unresolved lineage,
including during otherwise healthy releases.

| Root-owned release mode | DEMO submissions | LIVE entries | LIVE recovery mutations | Image requirement |
|---|---|---|---|---|
| SEALED | Closed | Closed | Closed | Tested supervised build |
| DEMO | Open for eligible accounts | Closed | Closed on an ordinary DEMO artifact | Tested supervised build |
| CAPABLE | Open for eligible accounts | Closed | Available with valid account-scoped recovery authority | Attested LIVE-capable build |
| BOTH | Open for eligible accounts | Open for eligible accounts | Available with valid account-scoped recovery authority | Attested LIVE-capable build and a retained capable rollback set |

### CAPABLE activation and DEMO certification

1. Keep SEALED through deployment and observation of the corrected revision. Capture the eight required CI
   jobs, accepted VPS revision, all three production aliases, successful storage and rollback checks, and
   the authenticated admin and user smoke checks. Record any account-scoped review separately.
2. Obtain explicit approval for CAPABLE. While still SEALED, the VPS operator prepares a signed recovery
   image set by setting `/etc/cosmicforge-trading/sealed-build-mode` to an exact line containing `ATTESTED`,
   owned by root with mode `0600`, and deploying a new tested main revision through the signed pipeline.
   Confirm that revision is accepted with LIVE build capability and both submission gates closed. Reconcile
   positions, orders and unresolved intents at the venue before changing profile.
3. The VPS operator sets the existing root-owned `/etc/cosmicforge-trading/release-mode` to an exact line
   containing `CAPABLE`, with mode `0600`. Use the normal signed, supervised release of a distinct tested
   main revision. A same-revision check verifies the serving containers without recreating them. Verify LIVE
   attestation for the bot, user and admin images, DEMO configured and effective, LIVE configured and
   effective closed, and authenticated emergency access. Record the retained capable revision. Its rollback
   runs in CAPABLE, preserving authorised protection even if the attempted release reached the broker.
4. Use only dedicated, explicitly authorized DEMO test accounts. Include Binance, Bybit and BingX where the
   exact adapter/environment has certified entries, income and protective order read-back. Test idle,
   authorized, revoked, disconnected and recovering accounts side by side. Exercise new entry and fills,
   protective order placement and read-back, authorized reduction, unknown-submit recovery, worker takeover,
   retry and risk limits. Verify customer and administrator status with their dedicated test identities.
5. Retain dated decision, broker, ownership, entitlement, consent, risk, execution, recovery and protection
   evidence for each account and market. Measure the required observation period against the existing
   strategy and venue acceptance criteria. Record refusals, skipped scenarios and unauthorised venues
   explicitly. Demonstrate encrypted isolated PostgreSQL and SQLite restoration and verify that revocation
   still holds after restoration.

### BOTH activation

1. Obtain separate real-money approval after DEMO certification. Verify venue and strategy mandates, the
   authorised account cohort, valid credentials, KYC and entitlement, unique strategy ownership, explicit
   account-level LIVE consent, risk limits, complete broker reconciliation and working position protection.
2. Confirm the current and retained rollback images are independently verified, signed and LIVE-capable.
   Review the revocation anchor, current live positions and orders, emergency authority, monitoring and
   operator access. Installation still requires a distinct tested main revision.
3. The VPS operator sets the same root-owned mode file to `BOTH` with mode `0600`. Deploy through the
   signed pipeline. Verify effective gates, account restrictions, protection, alerts and exact release
   revisions before expanding the approved cohort. Do not use real-money orders to test the release.
4. If new LIVE entries must stop, use the authorised CAPABLE recovery path so entitled workers can continue
   protecting and reducing existing positions. A rollback from BOTH closes LIVE entries and requires
   capable recovery images. Before returning to SEALED, obtain venue evidence that no work needs mutation.

## 14. Certification record

Use the [readiness and acceptance register](CFTRADEX_READINESS.md). Save the exact commit, CI URL, UTC timestamps, container revisions and health, migration version, backup checks, worker status, gateway results, portal deployment IDs, negative security tests and read-only reconciliation evidence. Keep account identifiers and secret values out of the report. Record unresolved evidence as blocked. No infrastructure result authorizes broker mutations.
