# Branch consolidation — 2026-12-19

The production source is consolidated from the current main ed130f9ff86bbd2c77e57c429f2c88d95ef5c4f0, the website release, sealed idle-demo onboarding fix, per-position budget fix, dashboard UX work and legacy sizing fixes. The website branch already includes the SEO, SSH diagnostics and audit branches. The main and earlier handover branch have identical or already-contained code. The older Step 1 documentation patch is identical to main.

The superseded aggregate allocation and mixed preview commits are retained in merge ancestry only: their incorrect combined allocation cap must not overwrite the per-position maximum. One-off VPS repair installers are archived as non-executable .txt sources in docs/archives/deployment. They are historical evidence, pinned to old host conditions and revisions; do not execute them or use them as a production installer. The Docker-aware audit-host update is included in active source. The old standalone Contabo installer used a different upstream repository and service topology and is not the production deployment path.

The website Compose change was merged with the current user-only SMTP secret mount. The website API client changes were merged with the latest market-chart and account endpoints. The production gate and live release policy remain unchanged. Successful CI is necessary but does not prove a live-trading release, VPS bundle installation, actual order submission, or Vercel publication. No real-money release certification is implied.

## Integrated original branches
- ccr-7abcdccd-yxfp0a — c0865ed1f86f1a6b51570d8da67f07cad3aeeaf8
- ccr-b0495102-vs44aw — 437a049e6722286d8b4cab3f05fa22a113727b55
- codex/cftradex-public-website — 27fdbad214fad4e4eebea7198a64d7914dd5955a
- codex/cftradex-search-resources-84461d3 — 84461d3cfec77618c24307f54f10382784affe26
- codex/cftradex-ssh-reachability — 58b32f94324863c018f36250aa68d57905a30d0f
- fix/deployment-idle-demo-onboarding — c63d3cd1c9e78be38b4da71192d3b64060ff3f18
- fix/per-position-cap-autopilot — d8ea27555fb59b1c072e6225b874267e1c193485
- fix/total-allocation-autopilot-ux — 9234659c05ee51b83c37cf475c5ba3bbde3b7a13
- fix/workspace-ux-density — d6f4160e3f62eff556cdfc4ffbf4f0208a4f285b
- main — ed130f9ff86bbd2c77e57c429f2c88d95ef5c4f0
- ops/automatic-paper-handover — 2143e75f72fc7c82bdbd81f981dd8e58ddf78bd5
- ops/cftradex-api-repair-81c6402 — 1721b3cdda5ce9bfbf23d62dcbbc5616644685f8
- ops/cftradex-mail-2143e75 — f30d4812816c05f19089645f56adc532e8d2c1b4
- ops/install-paper-handover — 908f3f2a37d82e571abcf8eb40c63857d3c01e4c
- review/combined-allocation-workspace-ux — 4a86130b20dd5af4afdffd009c5252a609b4dfec
- step1-portal-to-engine — f85a6cf04660a6a74d0bbb08bc12b75b08ae9eae
- ui/tradex-market-overview-ed130f9 — ed130f9ff86bbd2c77e57c429f2c88d95ef5c4f0
