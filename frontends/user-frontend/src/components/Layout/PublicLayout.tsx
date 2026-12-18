import { accountUrl, publicUrl } from "@/site/destinations";
import { Link, Outlet, useLocation } from "react-router-dom";
import { useEffect, useState, useRef } from "react";
import { Menu, X, ChevronDown, ArrowRight } from "lucide-react";
import { RiskNotice } from "@/components/Legal/RiskNotice";
import { useMarketing } from "@/context/MarketingContext";
import { Appearance, Brand } from "@/site/Theme";
import { pages, legal } from "@/site/catalog";
const product = [
  ["Product overview", "/features"],
  ["Technology", "/technology"],
  ["Risk Management", "/risk-management"],
];
const resources = [
  ["Resource library", "/resources"],
  ["Paper trading guide", "/guides/paper-trading"],
  ["Backtesting guide", "/guides/backtesting"],
  ["Fee calculator", "/tools/futures-fee-calculator"],
  ["FAQ", "/faq"],
  ["Platform status", "/status"],
  ["Support", "/dashboard/support"],
];
const primary = [
  ["How It Works", "/how-it-works"],
  ["Markets and Brokers", "/markets"],
  ["Track Record", "/track-record"],
  ["Pricing", "/pricing"],
];
const footer = {
  Product: [...product, ...primary],
  Resources: resources,
  Company: [
    ["About CF TradeX", "/about"],
    ["Terms of service", "/terms"],
    ["Privacy policy", "/privacy"],
    ["Risk disclosure", "/risk-disclosure"],
  ],
};
function links(items: string[][]) {
  return items.map(([name, url]) => (
    <Link key={url} to={url.startsWith("/dashboard") ? accountUrl(url) : publicUrl(url)}>
      {name}
    </Link>
  ));
}
export function PublicLayout() {
  const { pathname, hash } = useLocation();
  const [open, setOpen] = useState(""),
    [mobile, show] = useState(false);
  const { trackEvent, consent, allow } = useMarketing();
  const header = useRef<HTMLElement>(null);
  useEffect(() => {
    function close() {
      setOpen("");
      show(false);
    }
    function outside(e: Event) {
      if (!header.current?.contains(e.target as Node)) close();
    }
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    window.addEventListener("popstate", close);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("popstate", close);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
    };
  }, []);
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
    else window.scrollTo({ top: 0, behavior: "instant" });
    const observer = new IntersectionObserver((entries) =>
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add("seen");
          observer.unobserve(e.target);
        }
      }),
    );
    document
      .querySelectorAll(".blockSection")
      .forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [pathname, hash]);
  function dropdown(label: string, items: string[][]) {
    return (
      <div className="drop">
        <button
          aria-expanded={open === label}
          onClick={() => setOpen(open === label ? "" : label)}
        >
          {label}
          <ChevronDown size={14} />
        </button>
        <div hidden={open !== label}>{links(items)}</div>
      </div>
    );
  }
  return (
    <div className="cx">
      <a href="#main" className="skip">
        Skip to content
      </a>
      <header
        className="mast"
        ref={header}
        onClick={(e) => {
          if ((e.target as Element).closest("a")) {
            setOpen("");
            show(false);
          }
        }}
      >
        <div>
          <Link to={publicUrl("/")} aria-label="CF TradeX home">
            <Brand />
          </Link>
          <nav aria-label="Primary" className={mobile ? "expanded" : ""}>
            {dropdown("Product", product)}
            {links(primary)}
            {dropdown("Resources", resources)}
            <Link className="phoneSign" to={accountUrl("/login")}>
              Sign In
            </Link>
          </nav>
          <div className="account">
            <Appearance />
            <Link to={accountUrl("/login")} className="sign">
              Sign In
            </Link>
            <Link className="cta" to={accountUrl("/register")}>
              Get Started <ArrowRight size={16} />
            </Link>
            <button
              className="hamburger"
              aria-label="Menu"
              aria-expanded={mobile}
              onClick={() => show(!mobile)}
            >
              {mobile ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <main id="main">
        <Outlet />
      </main>
      {pages[pathname] && !legal.includes(pathname) && (
        <section className="closing">
          <h2>Start with a demo account</h2>
          <p>
            Explore automation with virtual funds before considering real
            exposure.
          </p>
          <Link
            className="cta"
            to={accountUrl("/register")}
            onClick={() =>
              trackEvent("cta_click", pathname, { label: "bottom_cta" })
            }
          >
            Get Started <ArrowRight size={17} />
          </Link>
        </section>
      )}
      <footer className="wrap">
        <div>
          <Link to={publicUrl("/")}>
            <Brand />
          </Link>
          {Object.entries(footer).map(([title, items]) => (
            <div key={title}>
              <b>{title}</b>
              {links(items)}
            </div>
          ))}
        </div>
        <RiskNotice />
        <div className="credits">
          © CF TradeX
          <label>
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => allow(e.target.checked)}
            />{" "}
            Allow optional analytics
          </label>
        </div>
      </footer>
    </div>
  );
}
