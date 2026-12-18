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
for (const url of urls) {
  const u = new URL(url);
  assert.equal(u.origin, "https://cftradex.com");
  const html = readFileSync(
    (u.pathname === "/" ? "index" : u.pathname.slice(1)) + ".html",
    "utf8",
  );
  assert(
    html.includes('rel="canonical" href="' + url + '"') &&
      html.includes("index,follow") &&
      html.includes("<h1"),
    url,
  );
}
console.log("Public-only website verified:", urls.length, "indexable pages");
