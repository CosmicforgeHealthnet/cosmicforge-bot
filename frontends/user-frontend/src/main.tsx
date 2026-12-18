import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import "./index.css";
import "./site/site.css";
import App from "@/App";

// Begin the portal session check on a warm connection to its configured API.
if (import.meta.env.VITE_CF_TARGET === "portal") {
  const hint = document.createElement("link");
  hint.rel = "preconnect";
  hint.href = import.meta.env.VITE_API_BASE;
  hint.crossOrigin = "use-credentials";
  document.head.append(hint);
}

const root = document.getElementById("root")!;
const app = (
  <StrictMode>
    <App />
  </StrictMode>
);
if (root.hasAttribute("data-rendered")) hydrateRoot(root, app);
else createRoot(root).render(app);
