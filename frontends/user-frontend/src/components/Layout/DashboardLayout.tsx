import { useEffect, useRef, useState, Suspense } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Bot,
  Zap,
  Activity,
  History,
  Wallet,
  Layers,
  LineChart,
  CreditCard,
  User,
  Shield,
  BadgeCheck,
  LifeBuoy,
  LogOut,
  Menu,
  Search,
  X,
  Bell,
  PanelLeft,
} from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { Appearance, Brand } from "@/site/Theme";
import { NotificationBell } from "../Dashboard/NotificationBell";
import { TradingModeBanner } from "./TradingModeBanner";
import { ReconsentPrompt } from "../Legal/ReconsentPrompt";
import { ErrorBoundary } from "../System/ErrorBoundary";
import "./workspace.css";

const groups = [
  [
    "Workspace",
    [
      ["Overview", "", LayoutDashboard],
      ["Bots", "bots", Bot],
      ["Auto Pilot", "auto-pilot", Zap],
      ["Signals", "signals", Activity],
      ["Simulations", "backtests", History],
    ],
  ],
  [
    "Accounts & reporting",
    [
      ["Brokers", "brokers", Wallet],
      ["Portfolio", "portfolio", Layers],
      ["Analytics", "analytics", LineChart],
    ],
  ],
  [
    "Account",
    [
      ["Subscription", "subscription", CreditCard],
      ["Profile", "profile", User],
      ["Security", "security", Shield],
      ["Verification", "kyc", BadgeCheck],
      ["Notifications", "notifications", Bell],
      ["Support", "support", LifeBuoy],
    ],
  ],
] as const;
const url = (path: string) => (path ? "/dashboard/" + path : "/dashboard");
export function DashboardLayout() {
  const { pathname } = useLocation();
  const { logout } = useAuth();
  const drawer = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLDialogElement>(null);
  const [compact, toggle] = useState(() => {
    try { return localStorage.getItem("cx-rail") === "compact"; }
    catch { return false; }
  });
  const main = useRef<HTMLElement>(null);
  const previous = useRef(pathname);
  const [query, filter] = useState("");
  function openSearch() {
    filter("");
    search.current?.showModal();
    search.current?.querySelector("input")?.focus();
  }
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k" ||
          event.altKey || event.shiftKey || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      openSearch();
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
  const items = groups.flatMap(([, links]) => [...links]);
  const matches = items.filter(([name,path]) =>
    (name + " " + path).toLowerCase().includes(query.trim().toLowerCase()));
  const current =
    items.find(([, path]) => path === (pathname.split("/")[2] ?? ""))?.[0] ??
    "Workspace";
  useEffect(() => {
    drawer.current?.close();
    search.current?.close();
    if (previous.current !== pathname) main.current?.focus({ preventScroll: true });
    previous.current = pathname;
    window.scrollTo(0, 0);
  }, [pathname]);
  const navigation = (
    <>
      <Link to="/dashboard" className="identity">
        <Brand />
      </Link>
      <nav aria-label="Workspace">
        {groups.map(([group, links]) => (
          <section key={group}>
            <small>{group}</small>
            {links.map(([name, path, Icon]) => (
              <NavLink
                end={!path}
                title={name}
                aria-label={name}
                key={path}
                to={url(path)}
                onClick={() => drawer.current?.close()}
              >
                <Icon size={18} />
                <span>{name}</span>
              </NavLink>
            ))}
          </section>
        ))}
      </nav>
      <button aria-label="Sign out" onClick={logout}>
        <LogOut size={18} />
        <span>Sign out</span>
      </button>
    </>
  );
  return (
    <div className="desk">
      <a className="skip" href="#workspace-main">Skip to workspace</a>
      <aside className={"rail " + (compact ? "compact" : "")}>
        {navigation}
      </aside>
      <dialog ref={drawer} aria-label="Navigation" className="rail">
        <button
          aria-label="Close navigation"
          className="absolute right-1 top-2"
          onClick={() => drawer.current?.close()}
        >
          <X />
        </button>
        {navigation}
      </dialog>
      <div className="min-w-0 flex-1">
        <div className="desk-top">
          <header>
            <button
              className="wide"
              aria-label="Toggle sidebar"
              aria-expanded={!compact}
              onClick={() => {
                toggle(!compact);
                try { localStorage.setItem("cx-rail", compact ? "full" : "compact"); }
                catch { /* The preference remains available for this session. */ }
              }}
            >
              <PanelLeft size={19} />
            </button>
            <button
              className="narrow"
              aria-label="Open navigation"
              onClick={() => drawer.current?.showModal()}
            >
              <Menu size={20} />
            </button>
            <strong className="truncate">{current}</strong>
            <button
              className="finder"
              aria-label="Find a page"
              aria-keyshortcuts="Control+k Meta+k"
              onClick={openSearch}
            >
              <Search size={17} />
              <span>Find a page</span><kbd>Ctrl / ⌘ K</kbd>
            </button>
            <Appearance />
            <NotificationBell />
          </header>
          <TradingModeBanner />
        </div>
        <dialog aria-label="Find a page" ref={search} className="jump" onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          const links = Array.from(event.currentTarget.querySelectorAll("a"));
          if (!links.length) return;
          event.preventDefault();
          const index = links.findIndex(link => link === document.activeElement);
          const next = event.key === "ArrowDown" ? (index + 1) % links.length :
            index <= 0 ? links.length - 1 : index - 1;
          links[next].focus();
        }}>
          <div className="flex items-center gap-2">
            <input
              autoFocus
              type="search"
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing)
                  search.current?.querySelector("a")?.click();
              }}
              aria-label="Search navigation"
              placeholder="Find a page"
              value={query}
              onChange={(e) => filter(e.target.value)}
            />
            <button
              aria-label="Close search"
              onClick={() => search.current?.close()}
            >
              <X />
            </button>
          </div>
          {matches.map(([name, path, Icon]) => (
              <Link
                key={name}
                to={url(path)}
                onClick={() => search.current?.close()}
              >
                <Icon size={17} />
                {name}
              </Link>
            ))}
          {!matches.length && <p role="status" className="p-3">No matching pages. Try a shorter search.</p>}
        </dialog>
        <main className="desk-body" id="workspace-main" tabIndex={-1} ref={main} aria-label={current}>
          <ErrorBoundary key={pathname}>
          <Suspense fallback={<p role="status">Loading workspace…</p>}>
            <Outlet />
          </Suspense>
          </ErrorBoundary>
        </main>
        <ReconsentPrompt />
      </div>
    </div>
  );
}
