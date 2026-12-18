import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { pages } from "./catalog";
import { metadata } from "./metadata";

export function PageHead() {
  const { pathname } = useLocation();
  useEffect(() => {
    const head = document.head;
    head
      .querySelectorAll(
        'meta[property^="og:"],meta[name^="twitter:"],meta[name="description"],link[rel="canonical"],script[type="application/ld+json"]',
      )
      .forEach((node) => node.remove());
    const robots = head.querySelector("meta[name=robots]");
    if (
      import.meta.env.VITE_CF_TARGET === "portal" ||
      !Object.prototype.hasOwnProperty.call(pages, pathname)
    ) {
      robots?.setAttribute("content", "noindex");
      document.title = "CF TradeX | Account";
      return;
    }
    const { title, meta, url, json } = metadata(pathname);
    document.title = title;
    for (const [key, value] of Object.entries(meta)) {
      const attr = key.startsWith("og:") ? "property" : "name";
      const el =
        head.querySelector("meta[" + attr + '="' + key + '"]') ||
        document.createElement("meta");
      el.setAttribute(attr, key);
      el.setAttribute("content", value);
      if (!el.isConnected) head.appendChild(el);
    }
    const canonical = document.createElement("link");
    canonical.rel = "canonical";
    canonical.href = url;
    const schema = document.createElement("script");
    schema.type = "application/ld+json";
    schema.textContent = json;
    head.append(canonical, schema);
  }, [pathname]);
  return null;
}
