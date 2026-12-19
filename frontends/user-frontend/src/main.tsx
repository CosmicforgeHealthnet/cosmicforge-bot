import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import "./index.css";
import "./site/site.css";
import App from "@/App";
import "./site/costs.css";

const root = document.getElementById("root")!;
const app = (
  <StrictMode>
    <App />
  </StrictMode>
);
// An SPA fallback may serve the homepage HTML on a deep link.
const canonical = document.querySelector<HTMLLinkElement>(
  'link[rel="canonical"]',
);
if (
  root.hasAttribute("data-rendered") &&
  canonical && new URL(canonical.href).pathname === location.pathname
)
  hydrateRoot(root, app);
else createRoot(root).render(app);
