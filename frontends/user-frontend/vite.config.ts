import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { existsSync, readFileSync } from "node:fs";
import path from "path";

const website = process.env.CF_WEBSITE === "1";
const target = website
  ? "website"
  : process.env.CF_PORTAL === "1"
    ? "portal"
    : "combined";
if (target === "portal" && process.env.VITE_API_BASE !== "https://api.cftradex.com") {
  throw new Error("The production portal requires the approved user API origin");
}
export default defineConfig({
  define: { "import.meta.env.VITE_CF_TARGET": JSON.stringify(target) },
  publicDir: website ? false : "public",
  plugins: [
    react(),
    {
      name: "public-preview",
      configurePreviewServer(server) {
        // Mirror clean public URLs and the private noindex shell in local QA.
        server.middlewares.use((req, res, next) => {
          const url = new URL(req.url || "/", "http://localhost");
          const route = url.pathname;
          if (!/^\/[a-zA-Z0-9_\-/]*$/.test(route)) return next();
          if (route !== "/" && route.endsWith("/")) {
            res.writeHead(308, {
              Location: route.replace(/\/+$/, "") + url.search,
            });
            return res.end();
          }
          const privatePage =
            /^\/(dashboard(\/.*)?|login|register|verify-email|forgot-password|reset-password|welcome|setup-2fa|onboarding|payment\/success)$/.test(
              route,
            );
          const file =
            "dist/" +
            (privatePage
              ? "account"
              : route === "/"
                ? "index"
                : route.slice(1)) +
            ".html";
          const found = existsSync(file);
          res.writeHead(found ? 200 : 404, {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
          });
          res.end(readFileSync(found ? file : "dist/404.html"));
        });
      },
    },
  ],
  build: {
    ...(website
      ? { outDir: "../website-frontend/dist", emptyOutDir: true }
      : {}),
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, "index.html"),
        ...(website ? {} : { cati: path.resolve(__dirname, "cati.html") }),
      },
    },
  },
  resolve: {
    alias: {
      ...(website
        ? { "@/App": path.resolve(__dirname, "src/Website.tsx") }
        : {}),
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 5173, // User frontend on port 5173
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
      "/monitoring": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
});
