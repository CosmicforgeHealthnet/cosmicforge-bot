# CF TradeX production diagnostics

The GitHub Actions workflow runs on demand, after successful main CI and every 15 minutes. It authenticates to the pinned VPS with the existing `cfdeploy` key and issues the exact `diagnostics` command. The only diagnostic sudo invocation is the isolated Python supervisor with that fixed verb. The supervisor resolves the root-owned active bundle and executes its signed collector. The collector takes no arguments and reads local health, Docker status and aggregate database evidence. It opens no broker connection and sends no order or position instruction.

Read the workflow summary and download the corresponding `cf-production-diagnostics` artifact for the measurement and its UTC timestamp. Use the workflow run ID, attempt and serving SHA to correlate evidence. Keep the report inside the restricted repository. GitHub retains artifacts for up to 90 days, subject to repository policy.

## One-time VPS bootstrap

The signed release mechanism deliberately refuses revisions that change the installed forced command, sudo policy or supervisor. An administrator using an established trusted session must install these fixed entry points once. Use the exact reviewed revision after its eight PR CI jobs pass, coordinating the change with the first main deployment of that revision. The merged revision must contain identical bytes for these files.

1. Open a trusted root session. Wait until deploy, rollback and restore are idle. Verify that `/var/lib/cosmicforge-trading/deploy-state/lock` is absent and review the current release and active bundle. Verify root ownership and absence of group or world write access on the host library and its parent directories.
2. Stage the three reviewed Git blobs below in a root-only directory. Compare SHA-256 digests with the same blobs in the verified GitHub revision. Back up the current three library files and the effective sudoers drop-in together. Preserve owner and modes.
3. Check `bundle-supervisor.py` with `python3 -I -m py_compile`, `request-release.sh` with `bash -n` and the staged `sudoers` with `visudo -cf`. Install each replacement via a same-filesystem temporary file and atomic rename, with the permissions below. Replace the forced command last. Validate the complete sudo policy with `visudo -c`, check `sudo -n -l -U cfdeploy`, and verify the existing sshd Match settings. No SSH restart is required when the forced-command path remains the same.
4. The resulting sudo rules must allow only the existing zero-argument queue and the new exact diagnostic invocation. Confirm the existing restricted handshake still works. If any verification fails, restore the four previous files and revalidate the effective policy before retrying.
5. Let supervised CI sign, install and activate the bundle on main. If the deployment raced the bootstrap and reported `HOST_SUPERVISOR_UPGRADE_REQUIRED`, rerun the existing failed main jobs after installation. Keep the previous signed bundle and rollback images. When the main release and Vercel publication pass, require a successful diagnostic artifact for that same SHA.

| Reviewed file under `deploy/vps/` | Install path | Mode |
| --- | --- | --- |
| `bundle-supervisor.py` | `/usr/local/lib/cosmicforge-trading/vps/bundle-supervisor.py` | `0700` |
| `sudoers` | `/usr/local/lib/cosmicforge-trading/vps/sudoers` | `0644` |
| `sudoers` | `/etc/sudoers.d/cosmicforge-trading-ci` | `0440` |
| `request-release.sh` | `/usr/local/lib/cosmicforge-trading/vps/request-release.sh` | `0755` |

The GitHub environment remains restricted to main. Use the existing host pin, restricted key, signing key and release-mode setting. Future collector changes go through the ordinary signed bundle lifecycle.

## Interpret the evidence

- The container list reports health, revision, restarts and current resource samples. The runtime sample records scheduler progress, lease age, market-data freshness, effective DEMO and LIVE switches, and the transport policy for risk reduction. Risk-reduction permission on a particular position additionally depends on its account and venue.
- Broker data comes from the running worker's existing account observations. Missing or stale snapshots, unavailable separate books, ownership gaps and unmanaged balances, orders or positions remain visible. In the Binance read-only path the ordinary and conditional books are distinct. Bybit and BingX expose combined books. An order snapshot on a strategy-owned account can have narrower coverage. A zero count is meaningful only with matching observed-book coverage and a fresh observation. The report retains no broker credentials, account identifiers, order identifiers or balance amounts.
- PostgreSQL evidence covers the migration catalog and checksums, invalid indexes, unvalidated constraints, connections, worker assignments and cumulative database counters. The runtime database has a bounded SQLite quick check and local lineage and protection counts. The backup probe checks the most recent platform archive header and age. Verify full archive integrity, off-site retention and restoration in the existing authorized restore drill.
- Log samples contain severity and fixed incident category counts only. Unfiltered application logs remain on the host. A failed runtime or database probe, open LIVE entry permission, changed release during collection, or revision mismatch fails the workflow. Review market and broker warnings even when the infrastructure checks pass.
- For sustained acceptance, compare consecutive observations and record gaps, process restarts, counter resets, broker backoff and open incidents. GitHub schedules can be delayed. Measure actual elapsed coverage against H-SHADOW-7D and H-SHADOW-28D and retain the independent shadow, reconciliation and incident evidence those gates require. Scheduled diagnostics alone cannot establish continuous observations between samples, autonomous orders, deliverability or broker certification.
