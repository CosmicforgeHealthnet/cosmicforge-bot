# CF TradeX public site

The public website and authenticated portal share React components and have separate production builds. From this directory, run `node ../website-frontend/build.mjs` to build and verify the public site. The portal uses `CF_PORTAL=1 VITE_API_BASE=https://api.cftradex.com npm run build`. The combined local build remains available for review. Use Node 22 as in CI, Python 3 for the static audit and a separate user API for dynamic content. Public paths use the same React tree for build-time HTML and client hydration. Dashboard and authentication modules load on demand.

## Review a local build

From `frontends/user-frontend`, with the test user API listening on port 8100 and CORS configured for the preview origin, run

```sh
npm ci
npm test
VITE_API_BASE=http://127.0.0.1:8100 npm run build
npm run preview -- --host 127.0.0.1 --port 5173 --strictPort
```

In a second terminal in the same directory run

```sh
python3 scripts/audit-public.py http://127.0.0.1:5173
```

Use a fresh production build with the intended API base before release. Never publish the local QA output. The checkout contains Vercel and nginx targets. The intended hosting contract resolves public routes to their own HTML, with the noindex account shell only for known account paths. Check the actual host's redirects and missing-page responses after staging. Keep hashed assets immutable, revalidate HTML and purge changed CX assets when necessary.

## Content and approval

* The source artwork is the merged CX kit v2.0. The white and navy SVG files are complete path-based logos. Font subsets and both OFL notices live in `public/cx`. Keep the stock token values in `src/site/tokens.css`.
* The catalog in `src/site/catalog.ts` defines the current English public paths, metadata, FAQ and instrument descriptions. Extend it only for reviewed, substantive pages. Use a dedicated article template for signed and dated product updates or company announcements once supplied. Store author, publication date, last review, primary evidence, jurisdiction and approval state with each article. Do not list or index a draft.
* Before adding another language, introduce a locale-specific catalog and localized paths, including translated headings, title, description, FAQ, navigation and risk text. Request the same locale from the CMS and legal service. Review search terms, exchange availability and restrictions for each target region. Link only published equivalents with mutual hreflang, self-reference and x-default. Canonicalize each published translation to its own URL. English is currently the sole published variant.
* The marketing CMS supplies the optional home subtitle, matching feature descriptions and setup steps. Omit unreviewed claims, numerical results and credentials. Plans come from the public pricing service. Keep the consent-independent plan selection separate from optional marketing attribution.
* Public track record data passes through the user API to the bot backend’s publication endpoint. Only approved series belong there. Never substitute demo examples for reported performance. The activity panel is explicitly illustrative. The status page displays the backend's operational notices.
* Legal documents load from the legal service. Their URLs stay outside the sitemap and noindex pending publication review. Preserve version and draft notices. Review the existing support email and customer-facing company identity before releasing any legal text. Add social links only after ownership is verified.

## Search and consent

`VITE_SITE_URL` controls canonicals, sitemap and sharing URLs. The public website build sets it to `https://cftradex.com`. Use `VITE_GOOGLE_SITE_VERIFICATION` and `VITE_BING_SITE_VERIFICATION` for the public verification tags. After ownership verification, submit `/sitemap.xml` to both webmaster tools. Inspect representative URLs with JavaScript disabled and with the hosted crawler. Check Search Console coverage, CWV, search terms, countries, devices, CTR and conversions after release. Local validation cannot establish indexing or ranking.

The footer opt-in controls the existing marketing session and optional `VITE_GA_ID`. Leave GA disabled until privacy approval. For GA4, disable automatic enhanced measurement of page changes and forms, review regional consent obligations, and configure the host CSP for the approved tag and collection endpoints. Review the first-party session service's IP and user agent handling, retention and deletion policy. Do not pass names, account identifiers, emails, verification codes or broker credentials to analytics. Only approved, sanitized paths should be measured. Monitor eligible public visits, CTA clicks, pricing selections, registration requests and email verification independently. A registration request can also refer to an existing account.

## Release checks

Check all indexable documents, XML, redirects, structured data and private noindex behavior again on the intended staging host. Run the Schema.org validator and applicable Google rich result checks there. Test keyboard interaction, screen-reader announcements, reduced motion, theme changes, navigation and narrow-screen layout. Repeat performance tests with network and CPU throttling on representative devices and monitor real-user p75 after approval. Reconcile plan actions against the configured payment sandbox. The website does not enable any trading venue or alter trading permissions.
