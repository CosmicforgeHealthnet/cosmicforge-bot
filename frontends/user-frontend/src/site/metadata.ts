import { pages, origin, faq, legal } from "./catalog";
export function metadata(path: string) {
  const [name, description] = pages[path];
  const url = origin + path;
  const title = path === "/" ? "CF TradeX | " + name : name + " | CF TradeX";
  const resource = path.startsWith("/guides/") || path.startsWith("/tools/");
  const image = origin + "/cx/share.png";
  const graph: object[] = [
    {
      "@type": "Organization",
      "@id": origin + "/#organization",
      name: "CF TradeX",
      url: origin,
      logo: origin + "/cx/CX-app-512.png",
    },
    {
      "@type": "WebSite",
      "@id": origin + "/#website",
      name: "CF TradeX",
      url: origin,
      inLanguage: "en",
      publisher: { "@id": origin + "/#organization" },
    },
    {
      "@type": path === "/faq" ? "FAQPage" : "WebPage",
      name: title,
      url,
      description,
      inLanguage: "en",
      isPartOf: { "@id": origin + "/#website" },
      ...(path === "/faq"
        ? {
            mainEntity: faq.map(([name, text]) => ({
              "@type": "Question",
              name,
              acceptedAnswer: { "@type": "Answer", text },
            })),
          }
        : {}),
    },
  ];
  if (path === "/")
    graph.push({
      "@type": "SoftwareApplication",
      name: "CF TradeX",
      applicationCategory: "FinanceApplication",
      operatingSystem: "Web",
      description,
      url,
    });
  else
    graph.push({
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "CF TradeX",
          item: origin + "/",
        },
        ...(resource
          ? [
              {
                "@type": "ListItem",
                position: 2,
                name: "Resources",
                item: origin + "/resources",
              },
            ]
          : []),
        { "@type": "ListItem", position: resource ? 3 : 2, name, item: url },
      ],
    });
  const meta: Record<string, string> = {
    description,
    robots: legal.includes(path) ? "noindex,follow" : "index,follow",
    "og:title": title,
    "og:url": url,
    "og:description": description,
    "og:type": "website",
    "og:site_name": "CF TradeX",
    "og:image": image,
    "og:image:alt": "CF TradeX automated trading platform",
    "og:image:width": "1200",
    "og:image:height": "630",
    "twitter:card": "summary_large_image",
    "twitter:title": title,
    "twitter:description": description,
    "twitter:image": image,
  };
  if (import.meta.env.VITE_GOOGLE_SITE_VERIFICATION)
    meta["google-site-verification"] =
      import.meta.env.VITE_GOOGLE_SITE_VERIFICATION;
  if (import.meta.env.VITE_BING_SITE_VERIFICATION)
    meta["msvalidate.01"] = import.meta.env.VITE_BING_SITE_VERIFICATION;
  return {
    title,
    url,
    meta,
    json: JSON.stringify({
      "@context": "https://schema.org",
      "@graph": graph,
    }).replace(/</g, "\\u003c"),
  };
}
