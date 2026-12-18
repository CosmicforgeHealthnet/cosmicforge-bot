const id = import.meta.env.VITE_GA_ID;
let loaded = false;
type GWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};
export function analytics(enabled: boolean) {
  if (!id || !/^G-[A-Z0-9]+$/.test(id)) return;
  const w = window as GWindow;
  Reflect.set(w, "ga-disable-" + id, !enabled);
  if (!enabled || loaded) return;
  loaded = true;
  w.dataLayer = w.dataLayer || [];
  w.gtag = function () {
    // gtag.js consumes the native Arguments object as a command.
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer!.push(arguments);
  };
  w.gtag("js", new Date());
  w.gtag("config", id, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://www.googletagmanager.com/gtag/js?id=" + id;
  document.head.append(script);
}
export function measure(name: string, path: string) {
  if (loaded)
    (window as GWindow).gtag?.("event", name, {
      page_location: location.origin + path,
      page_referrer: document.referrer ? new URL(document.referrer).origin : "",
    });
}
