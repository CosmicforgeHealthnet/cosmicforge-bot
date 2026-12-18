# CF TradeX user frontend review

**Decision — hold production.** This branch is review material. No production trading, deployment, migrations, admin changes or backend changes. Base main was 01b41ed2c265104c9f1d2ef61f1a9718e0551d90 at branch creation. Existing public-site work in the other checkout was carried forward selectively. Its hosting changes were excluded.

## Audit and implementation

See [initial inventory](BASELINE.md) and [operation matrix](COVERAGE.md). These are a route inventory, static source mapping and targeted handler review. In particular, a partial row may be an adapter without a reachable complete workflow. Do not treat counts as a completion percentage. The route sweep and server verification below differ in scope.

|Spec|Changes and remaining review|
|---|---|
|A01–02|CX v2.0 logo assets, app icons, prepaint appearance bootstrap, cross-tab preference, semantic surfaces, text, controls and status colors. Legacy utilities and local styling remain. Check populated states and overlays manually.|
|A03–04|Removed example locations, sample activity and unsupported timestamps. Account security reads MFA, supports recovery, device revocation and global sign-out. The service sets is_current false for every session in user-backend/app/api/auth.py. Current-device detection needs a server fix.|
|A05|Grouped responsive navigation, page finder, child selection, closed mobile drawer, direct support, verification and notification paths. Search indexes destinations only.|
|A06–09|Bot event drilldown, recent trades, account equity, scoped performance and history. No synthetic profit series. Distinguish unsupported signals, gated simulation, demo CATI and legacy forex. Added stale, identity, environment and consent checks to deployment. Account mode is authoritative. Stopped bot archival requires confirmation and a fresh status read. Server-side concurrent restart protection still needs verification.|
|A10–11|Keep unavailable education and developer paths, versioned draft labels, consent and withdrawal controls. Registration waits for a successful documents response and links specific policy versions. Native modal confirmations and accessible notifications replace disparate prompts.|
|A12–13|One overview hierarchy, shared workspace navigation, private balance visibility, broker permission and wallet reads, transfer dry runs and approval checks, history and reconciliation. Reporting has account and interval selection. Large broker and dashboard components still need decomposition and state coverage.|
|A14–15|Cookie session and single-flight CSRF handling retained. Removed profile persistence, clear query cache across identity changes. Common appearance, focus, form and chart styles. Verify account switching across concurrent tabs, MFA, KYC camera and keyboard workflows on devices.|

Additional changes include server categories for support, push registration and self-test, country eligibility without granting trading permission, document replacement for editable cases, bot edit diffs, demo pairing finalization and broker diagnostics. Only a signed-in user may finish pairing. Session ID stays within the connector workflow. The connector handles the pairing code. Verify that demo identity survives account creation in the service before enabling this in production.

Removed the Vite badge, unused notification hook, jwt-decode dependency, decorative financial sample, inert simulation submission path, fake security data, ineffective bot name edit and obsolete browser connector claim. The former public connector ZIP prompted for a secret pairing code. The current connector source in backends/mt-bridge/connector/pair.py expects a session ID. No replacement binary was built or distributed. A compatible trusted installation is required. Existing legacy strategy links redirect into deployment. No admin or infrastructure cleanup is included.

## Visual system and public delivery

The four on-white and on-navy logo and symbol SVGs plus favicon.svg under public/cx match the CX kit Original folder byte for byte. Public assets include app icons at 180, 192 and 512 px, favicon.ico, sharing card, Inter regular/bold and Manrope bold WOFF2 with OFL notices. Keep full marks intact. Use src/site/tokens.css, src/index.css and components/Layout/workspace.css under src for implementation details.

|Token|Light|Dark|
|---|---|---|
|Canvas|#FFFFFF|#080F20|
|Surface|#F1F4F9|#111D33|
|Text|#080F20|#FFFFFF|
|Secondary text|#526179|#C4CBD5|
|Link|#2563EB|#91B5FF|
|Action with white text|#2563EB|#2563EB|
|Rule|#D8E0ED|#2B3A54|

System follows OS changes. Appearance uses cx-theme. Pair status colors with text. Keep account context and financial units visible. Product references included public package descriptions for TradingView Lightweight Charts, Freqtrade and Jesse. Separate research, simulation, risk review and execution. Recharts remains the supported visualization dependency. Lightweight Charts would add a canvas renderer, Apache 2.0 and attribution obligations, keyboard and text alternatives, data synchronization and lifecycle maintenance. There is no verified general historical OHLCV and quote stream in the mounted user contract. Candles, indicators and price-overlay markers are deferred until an authorized instrument feed, units and timestamps exist. No simulated price feed is shipped.

See PUBLIC_SITE.md for static generation, canonicals, structured content and consent. The review host tests the expected routing contract. The production VPS may fall back to index.html, so verify direct URLs, private noindex, canonical and 404 responses on that host before release. Hosting configuration outside this frontend is unchanged. No promise of crawling, ranking or answer-engine inclusion.

## Reproduction and limits

Use Node 22 as in CI. Run npm ci, npm run lint, npm test and npm run build. A local isolated browser review can use a separate build with VITE_API_BASE=/review-api and python3 scripts/offline-review.py. This loopback server rejects API traffic. Do not use real identity or financial data. For browser tests install Python Playwright, Chromium and axe-core outside the production package. Set AXE_PATH to axe.min.js, REVIEW_DIR to an output directory, and CHROMIUM to the browser executable if needed. Run python3 scripts/check-workspace.py WIDTH for 320, 390, 768, 1024, 1440 and 1920. Run python3 scripts/check-interactions.py with system Chromium. For the recorded sweep a separate read-only review server also served selected public GETs from an isolated user service. It denied account access and writes. Private browser scenarios intercept requests with local fixtures. The static server reproduces offline states.

Coverage includes registration through dashboard, sessions and logout-all against an isolated user API with local email capture. Other private screenshots use fixture identity, sparse account data and unavailable responses. These tests cannot establish correctness of every control or unrestricted WCAG conformance. Outstanding checks include other browser engines, assistive technology, 200% zoom, populated charts and large accounts, stale data and reconnect races, session isolation, step-up, approved legal text, KYC review, push, provider checkout and cancellation, strategy evidence, stop-all partial failures and provider-side transfer reconciliation. Do not infer funded readiness from mocks. Inspect cookie forwarding to upstream reporting proxies, some of which read only Authorization. The generic bot creation proxy has no matching POST in the inspected bot instance router. Use only supported deployment paths.

## Promotion and recovery

Keep the PR in draft. Require passing repository CI on the exact revision, owner review, approved documents, host checks, verified broker and payment sandboxes, security and accessibility sign-off and rollback rehearsal. Confirm the production API origin and avoid test builds or fallback localhost. Preserve immutable prior assets, HTML, headers and the previous release ID. If approved later, monitor sign-in failures, stale deployment refusals, JS errors, broken deep links, missing data and web vitals. On regression restore the previous frontend artifact through the established portal process, revalidate HTML and service-worker caches, and check authentication, consent, mode labels and read-only account state. A UI rollback cannot undo orders or transfers. Reconcile unknown outcomes with the authoritative service before retrying.

## Additional integration and regression work

The updated matrix distinguishes six evidence levels. See COVERAGE.md for each method and path. Local evidence uses a disposable SQLite user service and synthetic identities. Refusal checks bundle the production adapters in memory and intercept every request. They check method, URL, failure handling and CSRF on protected writes. They cannot establish that upstream services accept a valid request.

|Area|What changed|What still requires staging|
|---|---|---|
|Account security|Tested enrollment, TOTP challenge and removal, password recovery, account changes and session revocation. Failed resend and recovery no longer claim delivery. Axios checks origin and requests missing CSRF tokens before writing.|Mail delivery, session rotation across hosts, recovery rate limits and authorization changes during active sessions. Move the display name to a request body or redact access logs.|
|Identity and consent|Requirements, case status, checklist, pending locks, intentional selfie start and withdrawal confirmation. Synthetic files took a local case through submission.|Approved policy versions, actual document processing, liveness provider and decisions. No admin actions were taken.|
|Brokers and trading|Enforce active instruments and verified environments, refuse fallback forex symbols and undersized fixed amounts. Display CATI levels from actual runtime data and suppress stale trading status on failed polls.|Approved non-production broker keys, signed bridge and pairing flow, market authorization and realistic reconciliation. No broker execution or actual capital transfers.|
|Reports and events|Fourteen detailed report choices, account and time filters, equity and drawdown, fill export with spreadsheet escaping, keyboard-accessible detail dialogs and separate overview and trade PDFs. Events invalidate active report queries.|Confirm engine identity forwarding, currency scope, fee precision, provider file contents and reconnect replay. No candle feed or fabricated indicator series.|
|Signals|Use server paging for active, all and historical records. Expired and target filters select compatible endpoints. Keyboard focus returns after details. Only active and pending-entry records can show remaining time. Validate display preferences before saving and expose refusals. Removed the unavailable forex tab.|Confirm alert timing, provider timestamps and authenticated preference persistence in staging.|
|Bot monitoring|Preserve decimal strings, show settlement assets individually and use server cursors for older trades. Display labeled records on mobile. Request events and history only when viewing the relevant tab.|Reconcile against non-production engine data, verify event timing and confirm scoped authorization through the proxy.|
|Portfolio|Show the reporting environment and flag unavailable accounts. Separate live and demo totals, label unrealized P&L as a percentage of wallet balance, respect transfer directions and preserve fractional amounts. Hide zero-filled totals when no account was read.|Confirm the settlement currency of aggregated balances. Reconcile transfers and timestamps against authorized provider history. The upstream list is limited to 50.|
|Risk and simulation|Risk validation and estimates remain separate from deployment. Invalidate outdated previews. Correct replay percentages and support local draft export while creation is blocked.|Risk calculator parameter alignment, approved strategy artifact and historical data. Historical fixture results are synthetic.|
|Billing|Read actual plan and checkout state, offer retry after lookup failure and reject insecure checkout destinations.|Configured sandbox, hosted checkout, signed webhook, renewal, cancellation and entitlement refresh.|
|Notifications and support|Centralize alert reads and acknowledgements, restore keyboard focus, avoid details on lock screens, expose device outages, and exercise ticket creation and follow-up.|Firebase web config, VAPID, Telegram bot, push endpoint schema and provider delivery. Confirm removal targets one device. The backend currently matches a token prefix.|
|Cleanup|Removed 197 lint warnings, redundant export control, unused Firebase declarations, redundant device helpers and dead forms. Retained actual service checks. Error paths avoid showing raw broker response bodies.|Enforce the existing repository checks on the reviewed commit. Keep production on its current release.|

### Repeating the checks

From the user frontend directory, build with VITE_API_BASE=/review-api and serve scripts/offline-review.py on loopback. Browser checks require Python Playwright, Chromium, a writable REVIEW_DIR and AXE_PATH pointing to axe.min.js. Run scripts/check-adapters.py, check-access.py, check-interactions.py, check-risk.py, check-integrations.py, check-signals.py, check-cati.py, check-portfolio.py and check-exports.py. Run check-workspace.py with each target width. The fixture server on port 3001 and check-engines.mjs require dedicated Firefox BiDi and WebKitGTK WebDriver sessions. Never substitute production credentials or a trading endpoint. Only scripts/check-adapters.py runs without a preview server.

### Isolated workspace and transaction tests

The optional command `python3 scripts/fixture-server.py --workspace` serves the review build at http://127.0.0.1:3002/dashboard with a labeled synthetic profile. It is a standalone loopback site. The preview creates no credentials, forwards no API calls and has no handler for writes. The public review and workspace servers use separate ports. Do not enter account information.

Run `python scripts/check-broker-policy.py` and `python scripts/check-lifecycle.py` against the local public review. These cover connection checks, policy changes, balance asset selection, a simulated offline sync failure, reconciliation, account removal, bot state transitions, stale archive confirmation and billing renewal. All write responses originate in the test. Supplying AXE_PATH runs additional accessibility checks with dialogs, a populated policy, active bots, billing, reports and export views open.

Financial mutations are never queued for replay after reconnect. The policy editor sends only changed values. Untouched null restrictions stay untouched. An explicitly cleared list sends an empty array, which blocks every entry in that list. The service excludes null updates, so it cannot clear an existing numeric limit or restore an unrestricted null list through this endpoint. The UI offers discard and never substitutes zero for a cleared numeric field. Recheck balances and permission status following a provider outage or manual intervention.

### Dependency and accessibility follow-up

The lockfile incorporates compatible security fixes including React Router DOM 7.18.8, Vite 7.3.8, typescript-eslint 8.76.0 and websocket-driver 0.8.3. No new runtime library was introduced. Recheck both `npm audit` and `npm audit --omit=dev` on the release candidate because the public advisory database changes over time.

Both 390 and 1440 px workspace sweeps run the configured WCAG 2.x A and AA axe rules. Additional checks exercise populated views, menus and dialogs. Registration uses high-contrast text on the permanent navy panel. Dashboard and checkout transitions follow the operating system's reduced-motion preference, including JavaScript-driven entry animations.
