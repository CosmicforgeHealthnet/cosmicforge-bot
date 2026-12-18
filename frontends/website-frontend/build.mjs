import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import assert from "node:assert/strict";

process.chdir(fileURLToPath(new URL("../user-frontend/", import.meta.url)));
execFileSync("npm", ["run", "build"], {
  stdio: "inherit",
  env: {
    ...process.env,
    CF_WEBSITE: "1",
    VITE_SITE_URL: "https://cftradex.com",
    VITE_API_BASE: "https://api.cftradex.com",
    VITE_APP_ENV: "PRODUCTION",
  },
});
process.chdir("../website-frontend/dist");
for (const privateFile of [
  "account.html",
  "cati.html",
  "firebase-messaging-sw.js",
  "connector",
])
  assert(!existsSync(privateFile), privateFile);
const js = readdirSync("assets")
  .filter((x) => x.endsWith(".js"))
  .map((x) => readFileSync("assets/" + x, "utf8"))
  .join("\n");
assert(js.includes("https://api.cftradex.com"));
assert(
  !/localhost:8000|\/api\/v1\/auth\/|admin-api\.cftradex\.com|cf_session/.test(
    js,
  ),
  "Unexpected private API in website",
);
const home = readFileSync("index.html", "utf8");
for (const path of ["/login", "/register", "/dashboard/support"])
  assert(home.includes('href="https://app.cftradex.com' + path + '"'), path);
const urls = [
  ...readFileSync("sitemap.xml", "utf8").matchAll(/<loc>(.*?)<\/loc>/g),
].map((m) => m[1]);
assert(urls.length >= 14 && new Set(urls).size === urls.length);
const titles = new Set();
const descriptions = new Set();
const edges = new Map();
for (const url of urls) {
  const u = new URL(url);
  assert.equal(u.origin, "https://cftradex.com");
  const html = readFileSync(
    (u.pathname === "/" ? "index" : u.pathname.slice(1)) + ".html",
    "utf8",
  );
  const title = html.match(/<title>(.*?)<\/title>/)?.[1];
  const description = html.match(/name="description" content="([^"]+)"/)?.[1];
  assert(title && !titles.has(title), "Missing or duplicate title on " + url);
  assert(
    description && !descriptions.has(description),
    "Missing or duplicate description on " + url,
  );
  titles.add(title);
  descriptions.add(description);
  assert.equal((html.match(/<h1(?: |>)/g) || []).length, 1, url);
  const schema = JSON.parse(
    html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)?.[1] ||
      "null",
  );
  assert(
    schema?.["@graph"]?.some((node) => node.url === url && node.name === title),
    url,
  );
  const links = [...html.matchAll(/<a\b[^>]*?\bhref="([^"]+)"/g)]
    .map((match) => new URL(match[1], url))
    .filter((link) => link.origin === u.origin)
    .map((link) => link.origin + link.pathname);
  edges.set(url, links);
  assert(
    html.includes('rel="canonical" href="' + url + '"') &&
      html.includes("index,follow") &&
      html.includes("<h1"),
    url,
  );
}
const reachable = new Set(["https://cftradex.com/"]);
for (const current of reachable) {
  for (const next of edges.get(current) || []) {
    if (edges.has(next)) reachable.add(next);
    else
      assert(
        ["/terms", "/privacy", "/risk-disclosure"].includes(
          new URL(next).pathname,
        ),
        "Missing public link target " + next + " on " + current,
      );
  }
}
for (const url of urls)
  assert(reachable.has(url), "No public link path to " + url);
for (const path of ["guides/backtesting", "tools/futures-fee-calculator"])
  assert(reachable.has("https://cftradex.com/" + path), path);
console.log("Public-only website verified:", urls.length, "indexable pages");
