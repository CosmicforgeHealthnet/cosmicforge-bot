import { build } from "vite";
import { cp, readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

// Serve a noindex HTML entry at the portal root for the release probe.
// Only the public project and combined local preview generate marketing pages.
if (process.env.CF_PORTAL === "1" && process.env.CF_WEBSITE !== "1") {
  const shell = await readFile("dist/index.html", "utf8");
  await writeFile("dist/account.html", shell);
  await writeFile("dist/robots.txt", "User-agent: *\nDisallow: /\n");
  process.exit(0);
}

await build({
  build: {
    ssr: "src/prerender.tsx",
    outDir: "node_modules/.cx-render",
    emptyOutDir: true,
    rollupOptions: {
      input: "src/prerender.tsx",
      output: { entryFileNames: "[name].mjs" },
    },
  },
});
const { pages, render, origin, legal } =
  await import("./node_modules/.cx-render/prerender.mjs");
const website = process.env.CF_WEBSITE === "1";
if (website) {
  await cp("public/cx", "../website-frontend/dist/cx", { recursive: true });
  for (const file of ["appearance.js", "site.webmanifest"])
    await cp("public/" + file, "../website-frontend/dist/" + file);
  process.chdir("../website-frontend");
}
const shell = await readFile("dist/index.html", "utf8");
if (!website) await writeFile("dist/account.html", shell);
await writeFile(
  "dist/404.html",
  shell
    .replace(
      "<title>CF TradeX</title>",
      "<title>Page not found | CF TradeX</title>",
    )
    .replace(
      '<div id="root"></div>',
      '<div id="root"><h1>Page not found</h1><a href="/">CF TradeX home</a></div>',
    ),
);
const paths = Object.keys(pages);
for (const path of paths) {
  const { head, html } = render(path);
  const file = "dist" + (path === "/" ? "/index" : path) + ".html";
  await mkdir(dirname(file), { recursive: true });
  const document = shell
    .replace(/<title>.*?<\/title>\s*<meta name="robots"[^>]+>/, () => head)
    .replace(
      '<div id="root"></div>',
      () => '<div id="root" data-rendered>' + html + "</div>",
    );
  if (
    !document.includes('rel="canonical"') ||
    !document.includes("data-rendered") ||
    document.includes("<!--$!")
  )
    throw Error("Failed to render " + path);
  await writeFile(file, document);
}
await writeFile(
  "dist/sitemap.xml",
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    paths
      .filter((path) => !legal.includes(path))
      .map((path) => "<url><loc>" + origin + path + "</loc></url>")
      .join("\n") +
    "\n</urlset>",
);
await writeFile(
  "dist/robots.txt",
  "User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /kyc/\nSitemap: " +
    origin +
    "/sitemap.xml\n",
);
