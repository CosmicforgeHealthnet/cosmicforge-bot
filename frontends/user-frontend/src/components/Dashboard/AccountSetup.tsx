import { useRef, useState } from "react";
import {
  ArrowUpRight,
  EyeOff,
  LayoutGrid,
  Activity,
  BellRing,
  Bot,
  BookOpen,
  Cable,
  ChartNoAxesCombined,
  ChevronRight,
  CreditCard,
  FlaskConical,
  Gauge,
  Headphones,
  IdCard,
  KeyRound,
  Layers,
  Radio,
  Settings2,
  ShieldCheck,
  UserRound,
  Wallet,
  Zap,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type BrokerAccount, type PortfolioSummary } from "@/api/client";
import { getSignalPreferences, updateSignalPreferences } from "@/api/signals";
import { CatiTrading } from "./CatiTrading";
import { MarketChart } from "./MarketChart";
import "./overview.css";

const paths = [
  ["Bots", "bots", Bot],
  ["Brokers", "brokers", Cable],
  ["Portfolio", "portfolio", Wallet],
  ["Analytics", "analytics", ChartNoAxesCombined],
  ["Signals", "signals", Radio],
  ["Simulations", "backtests", FlaskConical],
  ["Notifications", "notifications", BellRing],
  ["Security", "security", ShieldCheck],
  ["Academy", "academy", BookOpen],
  ["Account", "profile", UserRound],
  ["Subscription", "subscription", CreditCard],
  ["Verification", "kyc", IdCard],
  ["Developer", "developer", KeyRound],
  ["Support", "support", Headphones],
] as const;
const rules = [
  ["notifications_enabled", "Signal alerts", BellRing],
  ["notify_new_signal", "New signals", Radio],
  ["notify_entry_window_expiring", "Entry window closing", Gauge],
  ["notify_sl_hit", "Stop loss reached", ShieldCheck],
  ["notify_tp1_hit", "First target reached", Layers],
] as const;
type Rule = (typeof rules)[number][0];
const prefKey = ["signals", "preferences"];

function Automations() {
  const cache = useQueryClient();
  const settings = useQuery({
    queryKey: prefKey,
    queryFn: getSignalPreferences,
    retry: false,
  });
  const save = useMutation({
    mutationFn: async ({ key, value }: { key: Rule; value: boolean }) => {
      const updated = await updateSignalPreferences({ [key]: value });
      if (!updated || Boolean(updated[key]) !== value || updated[key] == null)
        throw Error("Change unconfirmed");
      return updated;
    },
    onMutate: () => cache.cancelQueries({ queryKey: prefKey }),
    onSuccess: (data) => {
      cache.setQueryData(prefKey, data);
    },
    onSettled: () => cache.invalidateQueries({ queryKey: prefKey }),
    retry: false,
  });
  const prefs = settings.data;
  return (
    <section className="md-card md-automation">
      <div className="md-row">
        <h2>
          <Zap size={17} /> Automations
        </h2>
        <Link to="/dashboard/signals" aria-label="All signal settings">
          <Settings2 size={17} />
        </Link>
      </div>
      {settings.isError || (!settings.isPending && !prefs) ? (
        <button onClick={() => settings.refetch()}>
          Alerts unavailable. Retry
        </button>
      ) : !prefs ? (
        <p role="status">Loading alert rules…</p>
      ) : (
        rules.map(([key, title, Icon]) => {
          const off =
            key !== "notifications_enabled" && !prefs.notifications_enabled;
          return (
            <button
              role="switch"
              aria-checked={!!prefs[key]}
              key={key}
              disabled={save.isPending || off || prefs[key] == null}
              onClick={() => save.mutate({ key, value: !prefs[key] })}
            >
              <Icon size={15} />
              {title}
              <i />
            </button>
          );
        })
      )}
      <p role="status" className={save.isError ? "md-down" : ""}>
        {save.isPending
          ? "Saving…"
          : save.isError
            ? "Couldn’t confirm the change. Check settings."
            : save.isSuccess
              ? "Alert settings saved"
              : prefs && !prefs.notifications_enabled
                ? "Turn on signal alerts to activate rules."
                : "Alerts only · No orders placed"}
      </p>
    </section>
  );
}

function QuickAccess() {
  const [all, expand] = useState(false);
  return (
    <section className="md-card md-quick">
      <div className="md-row">
        <h2>Quick access</h2>
        <button aria-expanded={all} onClick={() => expand(!all)}>
          {all ? "Show less" : "All tools"} <ChevronRight size={14} />
        </button>
      </div>
      <div>
        {paths.slice(0, all ? paths.length : 8).map(([label, path, Icon]) => (
          <Link to={"/dashboard/" + path} key={path}>
            <Icon size={18} />
            {label}
          </Link>
        ))}
      </div>
    </section>
  );
}

export function TradingOverview({
  accounts,
  summary,
  partial = false,
  onHideBalances,
}: {
  accounts?: BrokerAccount[];
  summary?: PortfolioSummary;
  partial?: boolean;
  onHideBalances?: () => void;
}) {
  const shortcuts = useRef<HTMLDivElement>(null);
  const bots = useQuery({
    queryKey: ["botInstances"],
    queryFn: () => api.getBotInstances(),
    refetchInterval: 30_000,
  });
  const known = !bots.isError && Array.isArray(bots.data);
  const running = known
    ? bots.data?.filter((bot) => bot.status === "active").length
    : undefined;
  const blocked = known
    ? bots.data?.filter(
        (bot) => bot.status === "error" || !!bot.block_reason_code,
      ).length
    : undefined;
  const linked = accounts?.filter((a) => a.status === "connected").length;
  const issue = accounts?.find((a) =>
    ["invalid", "error", "restricted", "validating", "draft"].includes(
      a.status,
    ),
  );
  const setup = linked === 0;
  const broker =
    issue?.broker_id === "binance" ? "Binance" : issue?.broker_id.toUpperCase();
  const mode = issue?.environment?.toUpperCase();
  const accountLabel = linked
    ? linked + " connected"
    : issue
      ? [broker, mode].filter(Boolean).join(" · ")
      : accounts?.length
        ? "Review accounts"
        : "Connect broker";
  const issueLabel =
    issue?.status === "validating"
      ? "Verifying"
      : issue?.status === "draft"
        ? "Resume setup"
        : issue?.status === "invalid"
          ? "Retry"
          : "Verify";
  return (
    <div className="market-desk">
      <div className="md-header">
        <h1>Trading overview</h1>
        <button
          className="md-jump"
          onClick={() => {
            shortcuts.current?.focus({ preventScroll: true });
            shortcuts.current?.scrollIntoView({ block: "start" });
          }}
        >
          <LayoutGrid size={15} /> Tools
        </button>
        <div>
          <Link to="/dashboard/backtests/new">
            <FlaskConical size={16} /> Simulate
          </Link>
          <Link className="cx-action" to="/dashboard/auto-pilot">
            <Zap size={16} /> Auto Pilot
          </Link>
        </div>
      </div>
      {summary?.environment && (
        <section className="md-kpis" aria-label="Account overview">
          <div><small>{summary.environment} equity{partial ? " · partial" : ""}</small><strong>{summary.total_portfolio_value == null || !Number.isFinite(summary.total_portfolio_value) ? "—" : summary.total_portfolio_value.toLocaleString(undefined,{maximumFractionDigits:2})}</strong></div>
          <div><small>Unrealized P&amp;L</small><strong className={summary.total_unrealized_pnl == null ? "" : summary.total_unrealized_pnl < 0 ? "md-down" : summary.total_unrealized_pnl > 0 ? "md-up" : ""}>{summary.total_unrealized_pnl == null || !Number.isFinite(summary.total_unrealized_pnl) ? "—" : summary.total_unrealized_pnl.toLocaleString(undefined,{maximumFractionDigits:2,signDisplay:"exceptZero"})}</strong></div>
          <div><small>Open positions</small><strong>{summary.open_positions_count ?? "—"}</strong></div>
          <div><small>Active bots</small><strong>{running ?? "—"}</strong></div>
          <div className="md-kpi-actions">{onHideBalances && <button aria-label="Hide balances" title="Hide balances" onClick={onHideBalances}><EyeOff size={16}/></button>}<Link to="/dashboard/portfolio">Portfolio <ArrowUpRight size={15}/></Link></div>
        </section>
      )}
      <div className="md-board">
        <MarketChart />
        <aside className="md-stack">
          <section
            className="md-card md-account"
            aria-label="Account and bot status"
          >
            <Link to="/dashboard/brokers">
              <span>
                <Cable size={17} />{" "}
                {accounts ? accountLabel : "Brokers unavailable"}
              </span>
              <b className={issue ? "attention" : ""}>
                {issue ? (linked ? "Review pending setup" : issueLabel) : linked ? "Brokers" : "Set up"}{" "}
                <ChevronRight size={14} />
              </b>
            </Link>
            <Link to={known && !bots.data?.length && linked ? "/dashboard/auto-pilot" : "/dashboard/bots"}>
              <span>
                <Bot size={17} />{" "}
                {known
                  ? bots.data?.length
                    ? running + " active · " + bots.data?.length + " bots"
                    : "No bots configured"
                  : bots.isError
                    ? "Bot status unknown"
                    : "Checking bots…"}
              </span>
              <b className={blocked ? "attention" : ""}>
                {blocked ? blocked + " flagged" : known && !bots.data?.length && linked ? "Configure" : "Manage"}{" "}
                <ChevronRight size={14} />
              </b>
            </Link>
            {!summary?.environment && !!linked && (
              <Link to="/dashboard/portfolio">
                <span>
                  <Activity size={17} />
                  {summary?.environment} positions
                </span>
                <b>
                  {partial ? "Partial · " : ""}
                  {summary?.environment
                    ? (summary.open_positions_count ?? "—")
                    : "—"}{" "}
                  <ArrowUpRight size={14} />
                </b>
              </Link>
            )}
          </section>
          <Automations />
        </aside>
        <div className="md-access" tabIndex={-1} ref={shortcuts}>
          <QuickAccess />
        </div>
        {setup && <CatiTrading setup />}
      </div>
      {!setup && <CatiTrading />}
    </div>
  );
}
