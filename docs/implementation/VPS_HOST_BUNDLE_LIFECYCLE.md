# CF TradeX — automated VPS host-bundle lifecycle

## Operational policy

Routine releases and changes to versioned host deployment files must deploy from GitHub without human approval. The existing restricted SSH deployment credential remains unchanged. This design deliberately trusts successfully tested `main` to authorize versioned root-executed deployment code. Protect the repository, workflow definitions, deployment environments and maintainer accounts accordingly: compromise of the signing environment or trusted main workflow can authorize privileged code. Cryptographic integrity does not substitute for securing GitHub.

This change does **not** broaden trading permissions or activate any venue. The root-owned release mode, independent CI evidence, current-main verification, lineage, live-capable recovery, database safety, and rollback gates remain in effect. Trading authorization is separate from deployment authorization.

## Continuous release

1. CI evaluates the content-addressed host manifest. An ordinary application-only change retains the prior digest.
2. If the digest has no tag, the main-only signing job waits for all eight required CI jobs to succeed, automatically signs the exact manifest with the dedicated Ed25519 key, and pushes an annotated tag `cftradex-host-bundle-<digest>`. No manual reviewer or wait timer is needed.
3. The deployment job uses the original pinned SSH access. The stable root supervisor independently checks the exact main tip and active CI job, reads regular blobs from Git under the restricted read-only account, and verifies the signature against the pinned public key.
4. Only verified files are staged in a private, content-addressed directory under `/usr/local/lib/cosmicforge-trading/bundles/`. Existing bundles are never edited.
5. The supervisor uses the existing shared deployment lock and runs the existing deploy, health and recovery implementation from that exact bundle. A failed release retains the previous active pointer; success atomically promotes the new pointer. The previous bundle remains available for operator recovery.
6. Website and portal publication retains the existing dependency on successful VPS deployment.

Root detail stays in the VPS systemd journal. GitHub receives allowlisted stage codes only. New codes distinguish signature/approval transport, immutable staging, pointer promotion, and the exceptional fixed-supervisor upgrade.

## One-time adoption (required on the existing VPS)

The current forced command cannot install a root supervisor or trust key. Do not give `cfdeploy` general sudo or replace the SSH key. This one-time operation must be performed in a trusted VPS administrator session, then normal application and versioned host-bundle deploys run through GitHub.

### A. Dedicated GitHub signing key

On a trusted administrator machine (Linux or WSL), generate a **new** key unrelated to SSH or trading attestations:

```bash
umask 077
openssl genpkey -algorithm ED25519 -out cftradex-host-bundle.key
openssl pkey -in cftradex-host-bundle.key -pubout -out cftradex-host-bundle.pub
```

In repository Settings > Environments create `vps-host-bundle-signing`:
- Restrict deployment branches to `main` only; no required reviewers, wait timer, or custom deployment protection rules.
- Add the private PEM as environment secret `CFTRADEX_HOST_BUNDLE_SIGNING_KEY` (never put it in Git, logs, chat, or a repository-wide secret).
- Keep existing `vps-production` SSH configuration. If an obsolete deployment approval rule is present, remove that rule only, not credential restrictions.
- Apply repository main protection and required automated CI checks to the extent supported by the GitHub plan, and secure access to workflows and secrets. Keep a securely stored offline copy of the key for recovery.

Only the public PEM is installed on the host. A protected main workflow holds the signing authority, so access to main/workflow changes must be treated as production administrative access.

### B. Trusted administrator bootstrap

Use the exact reviewed merged commit containing the new supervisor, checked out on a trusted machine. Do not execute a download piped into root shell, and do not accept a missing or unexpected public key. Before modifying the host, verify the expected hostname, examine the failed service journal and confirm the actual host topology. Do not change the release mode, existing data volumes, broker flags, or secrets.

Under an administrator-controlled maintenance window, ensure there is no active deploy/restore/rollback (the shared state lock must not exist). Verify that the existing root-controlled library, state and configuration directories are root-owned and not group/world-writable; investigate any discrepancy rather than blindly changing ownership. Keep the existing root files and gateway configuration backed up.

Stage the following files from the exact trusted checkout into an administrator-only directory on the VPS and install them with root ownership. Install the supervisor, trust key and fixed CI verifier before replacing the queue entry point, which is the final cutover. The SSH forced command and sudo grant stay unchanged:

| Checked-out file | Host path | Mode |
|---|---|---|
| `deploy/vps/bundle-supervisor.py` | `/usr/local/lib/cosmicforge-trading/vps/bundle-supervisor.py` | 0700 |
| `deploy/vps/verify-ci.py` | `/usr/local/lib/cosmicforge-trading/vps/verify-ci.py` | 0700 |
| `cftradex-host-bundle.pub` | `/etc/cosmicforge-trading/host-bundle-signing.pub` | 0644 |
| `deploy/vps/queue-release.sh` | `/usr/local/lib/cosmicforge-trading/vps/queue-release.sh` | 0755 |

Verify that the existing copies of `request-release.sh`, `sshd.conf` and `sudoers` in the host library match the exact checkout; inspect effective SSH and sudo policy separately. Validate the new queue with `bash -n` and the supervisor syntax before cutover. The queue is the only sudo entry point, and the public key's fingerprint must match the one generated in step A. Use atomic rename of the staged queue file on the same filesystem. The old queue backup is the rollback path for the one-time bootstrap, not a way to bypass release validation.

Install the updated read-only `audit-host.py` for administrator inventory if used. Do not replace legacy application bundle files merely to make the old comparison pass. The new supervisor will stage and activate the signed bundle on the first successful GitHub deployment.

### C. End-to-end acceptance

After A and B, run the CI workflow on current main (or retry its failed main run if its workflow already contains these jobs). Confirm the signing job creates an annotated tag automatically, all eight required tests are successful, the deployment job reaches the new supervisor, and the active symlink points inside the content-addressed store after health acceptance. Confirm a subsequent application-only commit skips signing and deploys through the existing key. Exercise deliberate signature rejection and failed release rollback in a disposable replica, not by manufacturing a failure on the serving trading engine.

The fixed trust boundary (supervisor, forced command, sudo policy, queue and independent CI verification policy) is not self-replaceable through ordinary deployment. Changes to that trust boundary or signing-key rotation require exceptional administrator maintenance. Ordinary host bundle script changes, including build/Compose/release/rollback logic, need no VPS visit or manual sign-off.

After migration, manual emergency recovery, if ever required, must use the active bundle's scripts and the existing shared lock. Keep previous bundles until retention is explicitly reviewed; do not delete the serving or recovery bundle.

## Gateway and remaining production certification

This change fixes versioned release orchestration, not the existing gateway's live state. Compare the installed gateway snippets with `deploy/vps/nginx-*.inc` and `nginx-zones.conf`; use the actual gateway topology, validate the prospective nginx configuration, then reload with rollback support. Verify approved website pricing and session origins, credentialed CORS, and denial of unapproved origins. Do not loosen cross-origin policy globally. Do not certify production or enable orders until the actual VPS, gateway, authenticated acceptance and venue checks are verified.
