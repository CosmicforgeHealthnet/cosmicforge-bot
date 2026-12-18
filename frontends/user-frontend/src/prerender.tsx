import { metadata } from "./site/metadata";
import { StaticRouter } from "react-router-dom";
import { renderToString } from "react-dom/server";
import { Site } from "./App";
import { pages, origin, legal } from "./site/catalog";
export { pages, origin, legal };

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
export function render(path: string) {
  const { title, url, meta, json } = metadata(path);
  const head =
    "<title>" +
    escape(title) +
    '</title><link rel="canonical" href="' +
    escape(url) +
    '"/>' +
    Object.entries(meta)
      .map(
        ([key, v]) =>
          "<meta " +
          (key.startsWith("og:") ? "property" : "name") +
          '="' +
          key +
          '" content="' +
          escape(v) +
          '"/>',
      )
      .join("\n") +
    '<script type="application/ld+json">' +
    json +
    "</script>";
  return {
    head,
    html: renderToString(
      <StaticRouter location={path}>
        <Site />
      </StaticRouter>,
    ),
  };
}
