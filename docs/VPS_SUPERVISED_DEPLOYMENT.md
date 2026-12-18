# Supervised VPS deployment and infrastructure acceptance

This procedure adopts the existing `cosmicforge-trading` Compose project on Ubuntu 24.04 at `77.216.185.254`. It reuses the PostgreSQL 16 container, PostgreSQL schema 61, the shared runtime database, the revocation anchor, GitHub read access for `cftrading`, and the existing deployment and backup directories. The starting revision is `8a68d9869c7a90b4bddb84a6f7fe12504f190a3b`. Keep the old image tags and deployment records. The engine, bot API replicas and PostgreSQL have no published ports. The gateway connects to the two portal APIs on loopback.

## 1. Install the reviewed deploy controls

Merge the infrastructure change through the usual main-branch review and CI. Run the following on the VPS from an existing administrative session. The GitHub key already used by `cftrading` must resolve the canonical SSH clone URL.

```bash
sudo -i
set -euo pipefail

repo=/opt/cosmicforge-trading/repo
state=/var/lib/cosmicforge-trading/deploy-state
bundle=/usr/local/lib/cosmicforge-trading
export COMPOSE_PROJECT_NAME=cosmicforge-trading
test -s "$state/current_tag"
test -r /etc/cosmicforge-trading/trading.env
test -s /etc/cosmicforge-trading/secrets/postgres_password
test -d /var/backups/cosmicforge-trading
cat "$state/current_tag"

docker compose version
docker ps --filter label=com.docker.compose.project=cosmicforge-trading \
  --format 'table {{.Names}}\t{{.Image}}\t{{.Ports}}'
docker volume inspect cosmicforge-trading_pg-data cosmicforge-trading_runtime-state cosmicforge-trading_golive-anchor \
  --format '{{.Name}}'
pg=$(docker ps -q --filter label=com.docker.compose.project=cosmicforge-trading \
  --filter label=com.docker.compose.service=postgres)
docker exec "$pg" psql -X -U cosmicforge -d cosmicforge -Atc \
  'SELECT max(version) FROM platform_schema_migrations;'
sudo -u cftrading git -C "$repo" fetch --no-tags \
  git@github.com:CosmicforgeHealthnet/cosmicforge-bot.git refs/heads/main
revision=$(sudo -u cftrading git -C "$repo" rev-parse --verify 'FETCH_HEAD^{commit}')
printf 'Reviewed main revision: %s\n' "$revision"
```

Check the SHA against the reviewed main commit in GitHub before installing. If the mount names differ, reconcile them with the existing Compose deployment and review the host overlay before proceeding. The launcher checks the actual mounted volumes and refuses a different layout. If an old VPS frontend or alternate trading worker appears in the listing, retire only those existing project services as part of the cutover. The expected initial deployment has the standard single trading worker and no VPS frontends.

```bash
install -d -o root -g root -m 0755 "$bundle" "$bundle"/{containers,staging,vps}
for file in containers/backend.Dockerfile staging/{deploy,rollback,restore,lib}.sh \
    staging/{release_gate.py,docker-compose.staging.yml} \
    vps/{compose.yml,host-env.sh,verify-ci.py,nginx-common.inc,nginx-user.inc,nginx-admin.inc,nginx-zones.conf,sudoers,sshd.conf}; do
  sudo -u cftrading git -C "$repo" show "$revision:deploy/$file" > "$bundle/$file.new"
  install -o root -g root -m 0644 "$bundle/$file.new" "$bundle/$file"
  rm "$bundle/$file.new"
done
for file in request-release.sh queue-release.sh release.sh; do
  sudo -u cftrading git -C "$repo" show "$revision:deploy/vps/$file" > "$bundle/vps/$file.new"
  install -o root -g root -m 0755 "$bundle/vps/$file.new" "$bundle/vps/$file"
  rm "$bundle/vps/$file.new"
done
# Restrict access to host-side logs, state and backups without replacing their contents.
chown root:root /var/lib/cosmicforge-trading "$state"
chmod 0700 /var/lib/cosmicforge-trading "$state"
```

The existing `trading.env` remains the source of credentials and bot configuration. Keep its database connection string pointing at `postgres:5432/cosmicforge`. The user API requires the existing shared `SECRET_KEY` and `CREDENTIAL_KEY` to satisfy the production validators. Verify the encryption key matches the stored records before proceeding. The launcher validates production settings before the swap. If a staged setting conflicts with the production runtime, stop and review the specific conflict. Existing account settings, risk parameters and risk strategies are outside this cutover.

## 2. Configure the Vercel projects and API gateway

Use two Vercel projects connected to this repository. For each, set Production Branch to `main`, Framework Preset to Vite, Install Command to `npm ci`, Build Command to `npm run build`, Output Directory to `dist` and Node.js to 22.x. The root directories are `frontends/user-frontend` and `frontends/admin-frontend`. Keep the existing admin feature flags if these projects already exist. For a new admin project use the production flags in `frontends/admin-frontend/.env.example`.

The VPS overlay and gateway restrict credentialed browser traffic to `app.cftradex.com` and `admin.cftradex.com` on Vercel, plus `api.cftradex.com` and `admin-api.cftradex.com` on the VPS. The shared site allows the existing Secure, host-only, SameSite cookies to work with credentialed CORS. Keep the apex reserved for the public site. Apply Vercel Deployment Protection to admin previews where available, and keep the admin API restricted at the gateway.

| Vercel project | Production environment variables |
| --- | --- |
| User | `VITE_API_BASE=https://api.cftradex.com`, `VITE_APP_ENV=PRODUCTION` |
| Admin | `VITE_API_BASE=https://admin-api.cftradex.com`, `VITE_ADMIN_API_BASE=https://admin-api.cftradex.com/admin-api` |

Edit the existing VPS env in place using `sudoedit /etc/cosmicforge-trading/trading.env`. Set these keys once with the actual hosts and keep the existing keys and passwords.

```dotenv
FRONTEND_URL=https://app.cftradex.com
CORS_ALLOWED_ORIGINS=https://app.cftradex.com,https://admin.cftradex.com
ADMIN_CORS_ORIGINS=https://admin.cftradex.com
```

For an existing host Nginx gateway, install only these uniquely named fragments. Provision the two API TLS certificates using the gateway's existing ACME or certificate process before enabling its API vhosts.

```bash
sudo install -d -m 0755 /etc/nginx/cosmicforge-trading
for component in common user admin; do
  sudo install -m 0644 "/usr/local/lib/cosmicforge-trading/vps/nginx-$component.inc" \
    "/etc/nginx/cosmicforge-trading/$component.inc"
done
sudo install -m 0644 /usr/local/lib/cosmicforge-trading/vps/nginx-zones.conf \
  /etc/nginx/conf.d/cosmicforge-trading-zones.conf
printf 'deny all;\n' | sudo tee /etc/nginx/cosmicforge-trading/admin-allowlist.inc >/dev/null
sudoedit /etc/nginx/cosmicforge-trading/admin-allowlist.inc
```

Add the actual office or VPN CIDRs as `allow CIDR;` lines before `deny all;`. Use the direct trusted gateway address as the source for that ACL. If an existing trusted load balancer fronts Nginx, ensure its verified client-address configuration applies to these vhosts. In the TLS server block for the user API add `include /etc/nginx/cosmicforge-trading/user.inc;`. In the admin API TLS server block add `include /etc/nginx/cosmicforge-trading/admin.inc;`. These are dedicated API hostnames. Keep all other vhosts, default routes and listeners. For a gateway other than host Nginx, translate these fragments into that gateway's configuration, including its access controls, KYC upload limit and unbuffered SSE. A gateway running inside a container needs an existing trusted path to the host loopback upstreams. Verify it before cutover. Leave the new API vhosts inactive until the internal acceptance check passes.

## 3. Set up the Actions-only SSH identity

On a trusted workstation create a key distinct from the existing repository deploy key.

```bash
ssh-keygen -t ed25519 -N '' -C cosmicforge-vps-actions -f ./cf-vps-actions
```

Transfer **only** `cf-vps-actions.pub` to the VPS through the existing administrative session. In that session, set `actions_pub` to the actual uploaded path and run the following.

```bash
sudo -i
set -euo pipefail
actions_pub=/root/cf-vps-actions.pub
bundle=/usr/local/lib/cosmicforge-trading
ssh-keygen -l -f "$actions_pub"
getent passwd cfdeploy >/dev/null || useradd --system --no-create-home --home-dir /nonexistent --shell /bin/sh cfdeploy
id cfdeploy
install -d -o root -g root -m 0755 /etc/ssh/authorized_keys
{ printf 'restrict '; cat "$actions_pub"; } > /etc/ssh/authorized_keys/cfdeploy
chown root:root /etc/ssh/authorized_keys/cfdeploy
chmod 0644 /etc/ssh/authorized_keys/cfdeploy
visudo -cf "$bundle/vps/sudoers"
install -o root -g root -m 0440 "$bundle/vps/sudoers" /etc/sudoers.d/cosmicforge-trading-ci
install -o root -g root -m 0644 "$bundle/vps/sshd.conf" /etc/ssh/sshd_config.d/90-cosmicforge-trading-ci.conf
sshd -t && systemctl reload ssh
sudo -l -U cfdeploy
ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
awk '{print "77.216.185.254 " $1 " " $2}' /etc/ssh/ssh_host_ed25519_key.pub
```

Confirm `cfdeploy` has no Docker membership and the sudo listing grants only the no-argument queue script. Its key is restricted to the literal command `deploy SHA RUN_ID RUN_ATTEMPT`. The root launcher authenticates the Git remote as the existing read-only service account, rejects stale main SHAs and rejects non-descendants of the last requested SHA. It runs only the installed control files and checks them against the tested commit. Review and reinstall the changed bundle with the same commands whenever a later release changes a privileged deployment file.

Create a fine-grained GitHub token with access to this repository only and repository **Actions: Read-only** permission. Keep the token on the VPS so it can independently verify the CI run even if an SSH request is forged. Install it through the existing root session before enabling the workflow.

```bash
read -rsp 'GitHub Actions reader token: ' cf_actions_reader
printf '\n'
umask 077
printf '%s\n' "$cf_actions_reader" > /etc/cosmicforge-trading/secrets/github_actions_reader
unset cf_actions_reader
chown root:root /etc/cosmicforge-trading/secrets/github_actions_reader
chmod 0600 /etc/cosmicforge-trading/secrets/github_actions_reader
```

In GitHub, create the **vps-production** environment and restrict its deployment branches to **main**. Put the **private** key into the environment secret `VPS_DEPLOY_KEY`. Put the host key line obtained from the VPS console into the environment secret `VPS_KNOWN_HOSTS`. For unattended operation leave required reviewers off and use protected main with required CI checks and review for deployment changes. Set the repository Actions variables `VPS_HOST=77.216.185.254` and `VPS_AUTO_DEPLOY=true`. These commands can be run on the trusted workstation after configuring the environment's branch restriction.

```bash
repo=CosmicforgeHealthnet/cosmicforge-bot
gh secret set VPS_DEPLOY_KEY --env vps-production --repo "$repo" < ./cf-vps-actions
gh secret set VPS_KNOWN_HOSTS --env vps-production --repo "$repo" < ./cf-vps-known-hosts
gh variable set VPS_HOST --body 77.216.185.254 --repo "$repo"
# Leave VPS_AUTO_DEPLOY off until the following venue review is complete.
```

### First switch to the broker mutation lock

Before the first acceptance deployment, use read-only venue records to check all accounts, positions, conditional orders and pending orders. Confirm either no exposure or independent venue-side protection for all existing and potential exposure. Stop if evidence is missing or stale, if a new unprotected position can open, or if protection depends on the bot. The acceptance lock blocks even cancels and protective mutations. The host operator records the verified outcome for this exact transition in the same root shell used to install the bundle. This is a human attestation, not automatic broker verification. Do not copy the command as a substitute for checking the venue.

```bash
read -rp 'Verified venue outcome (NO_EXPOSURE or VENUE_PROTECTED): ' outcome
[[ "$outcome" =~ ^(NO_EXPOSURE|VENUE_PROTECTED)$ ]] || exit 1
test ! -d "$state/lock"
review=$(mktemp "$state/.venue-review.XXXXXXXX")
printf '%s %s %s %s\n' "$(cat "$state/current_tag")" "$revision" "$outcome" "$(date -u +%s)" > "$review"
mv -T "$review" "$state/venue-review"
```

The check expires in one hour. Recheck the venue if the review expires before handover. The reviewed launcher and deploy script require the record before the initial swap. Subsequent deployments preserve the sealed baseline.

After branch protection with all eight required CI checks is active, enable deployment in the repository administrator session.

```bash
gh variable set VPS_AUTO_DEPLOY --body true --repo "$repo"
gh workflow run ci.yml --repo "$repo" --ref main
```

The final job executes only after the eight required CI jobs in the same run succeed. It requests that run's SHA. Actions cancellation or a lost SSH connection leaves an already-started host unit running under systemd with the same lock. Check the existing unit and deployment history before rerunning CI.

## 4. Verify acceptance and rollback behavior

Use the GitHub run's full SHA for `revision`. The VPS launcher backs up PostgreSQL and the online runtime database, validates migration compatibility, rolls the application with a SIGTERM grace period, and requires the monitor and ops tick to report healthy. The monitor verifies the trading process over Docker DNS, with no local web-server probe.

```bash
sudo -i
revision=REPLACE_WITH_FULL_CI_SHA
source /usr/local/lib/cosmicforge-trading/vps/host-env.sh
source /usr/local/lib/cosmicforge-trading/staging/lib.sh
journalctl -u "cosmicforge-release-$revision.service" --no-pager -n 120
cat "$DEPLOY_STATE_DIR/last_result.json"
test "$(cat "$DEPLOY_STATE_DIR/current_tag")" = "$revision"
compose_at "$revision" ps
compose_at "$revision" exec -T healthcheck python scripts/vps_health_check.py \
  --url http://bot-trading:8000 --acceptance --expect-revision "$revision" --json
curl -fsS http://127.0.0.1:18000/health
curl -fsS http://127.0.0.1:18100/health
```

Confirm `DEPLOYED`, release verdict `READY`, and infrastructure health `HEALTHY`. The supervisor, ownership lease, completed cycle, disk, market collection and the exact code revision are mandatory. Existing broker accounts must reconcile with fresh reads. An empty stack can pass without an account or a first CATI decision. An existing stale decision or unhealthy market collector blocks acceptance. The application rejects broker mutations, including reduce-only orders and cancels, during this acceptance phase. Ensure existing exposure has independent venue-side protection before moving to this mode.

Enable the dedicated API vhosts after the internal acceptance check passes. Check TLS, CORS and ACLs before directing browser traffic to the new Vercel builds. Run the admin CORS request from the allowlisted network, then verify the admin hostname returns 403 from outside it.

```bash
sudo nginx -t && sudo systemctl reload nginx
curl -si -X OPTIONS https://api.cftradex.com/api/v1/auth/csrf \
  -H 'Origin: https://app.cftradex.com' -H 'Access-Control-Request-Method: GET'
curl -si -X OPTIONS https://admin-api.cftradex.com/admin-api/api/admin/dashboard/summary \
  -H 'Origin: https://admin.cftradex.com' -H 'Access-Control-Request-Method: GET'
curl -so /dev/null -w '%{http_code}\n' https://api.cftradex.com/api/v1/admin-auth/login
```

Expect 200 preflights with the exact requesting origin and credentialed CORS, and 404 for the admin path on the user API hostname. Keep Vercel automatic domain assignment disabled and the Git ignored-build command at `exit 0`. After internal acceptance, confirm both CSRF GETs return JSON from their approved networks, including the admin login origin. The public runner must be outside the admin ACL. Set the following only after those checks pass. Use a Vercel deployment token restricted to the two linked projects with deployment and promotion access. Enter it at the hidden prompt.

```bash
repo=CosmicforgeHealthnet/cosmicforge-bot
gh secret set CFTRADEX_VERCEL_TOKEN --env vps-production --repo "$repo"
gh variable set CFTRADEX_PUBLISH_PORTALS --body true --repo "$repo"
gh workflow run ci.yml --repo "$repo" --ref main
```

The same serialized job explicitly builds both production targets with a per-build override after VPS success, verifies the Git source of both staged builds and rechecks main and the public gateway before promotion. It checks each domain after promotion. Vercel promotions are separate operations. If only one succeeds, inspect both assignments before retrying and keep API changes backward-compatible across the promotion window. Test sign-in, session refresh, admin MFA and dashboard reads on the Vercel custom domains. Use read-only acceptance checks. Keep deployment protection and the API allowlist in place.

After the first supervised deployment passes, later rejected releases automatically roll back to the previous accepted image set and verify it again. The pre-existing unsupervised release cannot prove the broker mutation lock. If the first replacement fails after the swap starts, the launcher stops the application stack and retains the PostgreSQL container, volumes, images, backups and history. Treat `REJECTED_NO_SAFE_BASELINE` or `ROLLBACK_FAILED` as an operator incident and check the recorded phase and gates before rerunning a corrected release. To perform a manual rollback to a supervised accepted SHA, use the same host bundle from a root shell.

```bash
source /usr/local/lib/cosmicforge-trading/vps/host-env.sh
bash /usr/local/lib/cosmicforge-trading/staging/rollback.sh PREVIOUS_ACCEPTED_SHA
```

Schema rollback is image-only when compatibility permits. Use the existing authorized restore procedure if database restore is needed. Never remove the deployment lock until you have confirmed the relevant unit and all deploy or rollback processes are stopped. Leave DEMO activation for a separate, operator-approved rollout with broker reconciliation and venue certification. LIVE submission stays closed.
