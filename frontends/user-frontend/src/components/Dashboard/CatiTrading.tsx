import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useInRouterContext } from 'react-router-dom';
import { apiClient } from '@/api/client';
import { isDemoEnvironment } from '@/utils/tradingMode';

/*
 * Customer trading status panel, fed by GET /api/v1/cati/runtime/dashboard
 * (through the user backend's /api/v1/cati proxy, never the engine directly).
 *
 * Every state is shown in plain language; a raw reason code appears only as
 * small secondary monospace text next to its human message. No raw
 * configuration or JSON is rendered here: that belongs to operator
 * diagnostics.
 *
 * Bot configuration (the order switch) is shown separately from the actual
 * entry permission, which is what decides whether an order can be placed.
 */

type Severity = 'info' | 'waiting' | 'blocked' | 'attention' | 'critical' | 'unknown';

type Reason = {
  code?: string | null;
  severity?: Severity | string | null;
  message?: string | null;
  action?: string | null;
  detail?: string | null;
};

type LatestSignal = {
  state?: 'SIGNAL' | 'NO_SIGNAL' | string | null;
  decision_time_ms?: number | null;
  symbol?: string | null;
  side?: string | null;
  score?: number | null;
  entry_reference?: number | string | null;
  stop?: number | string | null;
  target?: number | string | null;
  tradable_now?: boolean | null;
  reason?: Reason | null;
};

type ExperimentalDemo = {
  authorization_id?: string | null;
  label?: string | null;
  state?: 'ACTIVE' | 'EXPIRED' | 'REVOKED' | string | null;
  family_id?: string | null;
  research_status_at_grant?: string | null;
  max_entry_notional_usdt?: number | string | null;
  expires_at?: string | number | null;
  seconds_remaining?: number | null;
  granted_by?: string | null;
  approval_ref?: string | null;
};

type ProtectiveStop = {
  state?: 'PLACED' | 'UNVERIFIED' | 'NOT_RECORDED' | string | null;
  trigger_price?: number | string | null;
  requested_at_ms?: number | null;
  detail?: string | null;
};

type Position = {
  symbol?: string | null;
  side?: string | null;
  quantity?: number | string | null;
  entry_price?: number | string | null;
  mark_price?: number | string | null;
  unrealized_pnl?: number | string | null;
  leverage?: number | string | null;
  liquidation_price?: number | string | null;
  protective_stop?: ProtectiveStop | null;
};

type Trade = {
  time_ms?: number | null;
  symbol?: string | null;
  side?: string | null;
  price?: number | string | null;
  quantity?: number | string | null;
  realized_pnl?: number | string | null;
  commission?: number | string | null;
  leg?: string | null;
  label?: 'STRATEGY' | 'EXPERIMENTAL_DEMO' | 'VENUE_CERTIFICATION_TEST' | string | null;
};

type Account = {
  account_id: string;
  exchange?: string | null;
  environment?: string | null;
  real_money?: boolean | null;
  connection?: {
    health?: 'CONNECTED' | 'CONNECTING' | 'STALE' | 'ERROR' | string | null;
    status?: string | null;
    last_read_age_seconds?: number | null;
    problem?: Reason | null;
  } | null;
  bot?: {
    bots?: { id: string; status?: string | null; mode?: string | null }[] | null;
    running?: boolean | null;
    auto_trading_enabled?: boolean | null;
    engine_last_cycle_age_seconds?: number | null;
  } | null;
  last_evaluation?: {
    evaluated_at_ms?: number | null;
    stage?: string | null;
    result?: string | null;
    symbol?: string | null;
    side?: string | null;
    score?: number | null;
    signal_eligible?: boolean | null;
    reason?: Reason | null;
    orders_submitted?: boolean | null;
  } | null;
  entry_permission?: {
    state?: string | null;
    entries_allowed?: boolean | null;
    summary?: string | null;
    reason?: Reason | null;
    blockers?: Reason[] | null;
    strategy_authority?: string | null;
    reason_before_order_switch?: Reason | string | null;
  } | null;
  experimental_demo?: ExperimentalDemo | null;
  open_positions?: Position[] | null;
  recent_trades?: Trade[] | null;
  order_switch?: { demo_orders_enabled?: boolean | null; live_orders_enabled?: boolean | null } | null;
};

type DashboardState = {
  strategy?: string | null;
  latest_signal?: LatestSignal | null;
  accounts?: Account[] | null;
  status?: string | null;
  real_money_trading_possible?: boolean | null;
  generated_at_ms?: number | null;
};

// ---------------------------------------------------------------- formatting

function readable(value: string | null | undefined): string {
  if (!value) return 'Not available';
  const text = value.replace(/_/g, ' ').trim().toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatTime(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return 'Not available';
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? 'Not available' : date.toLocaleString();
}

function formatInstant(value: string | number | null | undefined): string {
  if (typeof value === 'number') return formatTime(value);
  if (!value) return 'Not available';
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? value : new Date(parsed).toLocaleString();
}

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

function formatAge(seconds: number | null | undefined): string {
  return typeof seconds === 'number' && Number.isFinite(seconds) ? `${formatDuration(seconds)} ago` : 'Not available';
}

/** Broker values arrive as decimal strings; they are shown as received, never re-rounded. */
function num(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  return String(value);
}

function compactPrice(value: number | string | null | undefined): string {
  const n = Number(value);
  return value == null || value === "" || !Number.isFinite(n) ? num(value) : n.toLocaleString("en-US", { maximumSignificantDigits: 8, useGrouping: false });
}

function signedClass(value: number | string | null | undefined): string {
  const n = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(n) || n === 0) return 'text-foreground';
  return n > 0 ? 'text-gain' : 'text-loss';
}

// ---------------------------------------------------------------- small parts

/** Router-aware link: the panel also renders on the standalone cati.html page, which has no router. */
function AppLink({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  const inRouter = useInRouterContext();
  return inRouter
    ? <Link to={to} className={className}>{children}</Link>
    : <a href={to} className={className}>{children}</a>;
}

const SEVERITY: Record<string, { label: string; className: string }> = {
  info: { label: 'Info', className: 'border-sky-500/30 bg-sky-500/10 text-sky-200' },
  waiting: { label: 'Waiting', className: 'border-border/40 bg-secondary/10 text-foreground' },
  blocked: { label: 'Blocked', className: 'border-amber-500/30 bg-amber-500/10 text-caution' },
  attention: { label: 'Needs attention', className: 'border-amber-500/30 bg-amber-500/10 text-caution' },
  critical: { label: 'Critical', className: 'border-red-500/40 bg-red-500/10 text-loss' },
  unknown: { label: 'Unknown', className: 'border-border/40 bg-secondary/10 text-muted-foreground' },
};

function severityOf(value: string | null | undefined) {
  return SEVERITY[(value || 'unknown').toLowerCase()] ?? SEVERITY.unknown;
}

function Badge({ className, children }: { className: string; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-semibold ${className}`}>{children}</span>;
}

function Code({ children }: { children: ReactNode }) {
  return <span className="ml-2 font-mono text-[11px] text-muted-foreground">{children}</span>;
}

/** A backend reason: human message first, the action, and the raw code as secondary text. */
function ReasonText({ reason, withSeverity = false }: { reason: Reason | null | undefined; withSeverity?: boolean }) {
  if (!reason) return null;
  const severity = severityOf(reason.severity);
  return (
    <div className="text-sm">
      <p>
        {withSeverity && <Badge className={`${severity.className} mr-2`}>{severity.label}</Badge>}
        <span>{reason.message || readable(reason.code)}</span>

      </p>
      {reason.action && <p className="mt-0.5 text-xs text-muted-foreground">{reason.action}</p>}
      {(reason.code || reason.detail) && <details className="mt-1 text-xs text-muted-foreground"><summary>Technical details</summary>{reason.code && <Code>{reason.code}</Code>}{reason.detail && <p className="font-mono break-words">{reason.detail}</p>}</details>}
    </div>
  );
}

function Tile({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-lg bg-secondary p-3">
      <h4 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{title}</h4>
      <div className="mt-2 space-y-1">{children}</div>
    </div>
  );
}

const HEALTH: Record<string, { label: string; className: string }> = {
  CONNECTED: { label: 'Connected', className: 'border-green-500/30 bg-green-500/10 text-gain' },
  CONNECTING: { label: 'Connecting', className: 'border-sky-500/30 bg-sky-500/10 text-sky-200' },
  STALE: { label: 'Data out of date', className: 'border-amber-500/30 bg-amber-500/10 text-caution' },
  ERROR: { label: 'Connection error', className: 'border-red-500/40 bg-red-500/10 text-loss' },
};

const TRADE_LABEL: Record<string, { label: string; className: string }> = {
  STRATEGY: { label: 'Strategy', className: 'border-sky-500/30 bg-sky-500/10 text-sky-200' },
  EXPERIMENTAL_DEMO: { label: 'Experimental demo', className: 'border-purple-500/30 bg-purple-500/10 text-link' },
  VENUE_CERTIFICATION_TEST: { label: 'Exchange test (not strategy)', className: 'border-border/40 bg-secondary/10 text-muted-foreground' },
};

// ---------------------------------------------------------------- sections

function EnvironmentBadge({ account }: { account: Account }) {
  // Demo only when the environment is positively DEMO/testnet and the backend does not say real money.
  const demo = isDemoEnvironment(account.environment) && account.real_money !== true;
  if (demo) {
    return <Badge className="border-blue-500/30 bg-blue-500/10 text-link">DEMO account — no real money</Badge>;
  }
  if (account.environment) {
    return <Badge className="border-red-500/40 bg-red-600 text-white">LIVE account — real money</Badge>;
  }
  return <Badge className="border-red-500/40 bg-red-500/15 text-loss">Environment unknown — treated as real money</Badge>;
}

function SignalPanel({ signal, strategy }: { signal: LatestSignal | null | undefined; strategy?: string | null }) {
  if (!signal || signal.state !== 'SIGNAL') {
    return (
      <div className="rounded-lg bg-secondary p-3">
        <p className="text-sm">{signal ? 'No signal' : 'No signal information yet'}</p>
        {signal?.decision_time_ms != null && <p className="text-xs text-muted-foreground">Last decision {formatTime(signal.decision_time_ms)}</p>}
        <div className="mt-1"><ReasonText reason={signal?.reason} /></div>
      </div>
    );
  }
  return (
    <div className="signal-brief rounded-lg bg-secondary p-4">
      <div className="flex flex-wrap items-center gap-2">
        <strong className="text-lg">{signal.symbol || 'Unknown symbol'}</strong>
        {signal.side && (
          <Badge className={signal.side === 'LONG' ? 'border-green-500/30 bg-green-500/10 text-gain' : 'border-red-500/30 bg-red-500/10 text-loss'}>
            {signal.side}
          </Badge>
        )}
        <span className="ml-auto text-xs text-muted-foreground">{signal.tradable_now ? 'Entry window open' : 'Entry window closed'}</span>
      </div>
      <dl>
        <div><dt>Entry reference</dt><dd title={num(signal.entry_reference)}>{compactPrice(signal.entry_reference)}</dd></div>
        <div><dt>Stop</dt><dd title={num(signal.stop)}>{compactPrice(signal.stop)}</dd></div>
        <div><dt>Target</dt><dd title={num(signal.target)}>{compactPrice(signal.target)}</dd></div>
      </dl>
      <p className="text-xs text-muted-foreground">Signal generated {formatTime(signal.decision_time_ms)}</p>
      <details>
        <summary>Signal details</summary>
        {strategy && <p>{readable(strategy)}</p>}
        {typeof signal.score === 'number' && <p>Score {signal.score.toFixed(2)}</p>}
        <ReasonText reason={signal.reason} />
      </details>
    </div>
  );
}

function ExperimentalDemoNotice({ demo }: { demo: ExperimentalDemo | null | undefined }) {
  if (!demo) return null;
  if (demo.state !== 'ACTIVE') {
    return (
      <p className="mt-3 text-xs text-muted-foreground">
        Experimental demo authorization {demo.state === 'REVOKED' ? 'revoked' : demo.state === 'EXPIRED' ? 'expired' : 'not active'}.
        {demo.state && <Code>{demo.state}</Code>}
      </p>
    );
  }
  return (
    <div className="mt-3 rounded-lg border border-purple-500/30 bg-purple-500/10 p-3 text-sm" role="status">
      <div className="flex flex-wrap items-center gap-2">
        <Badge className="border-purple-400/40 bg-purple-500/20 text-link">EXPERIMENTAL DEMO</Badge>
        {typeof demo.seconds_remaining === 'number' && <span className="text-link">{formatDuration(demo.seconds_remaining)} remaining</span>}
      </div>
      <p className="mt-2 text-link">
        A time-limited demo authorization lets this strategy place orders on this demo account only. The strategy is not
        certified, and this authorization gives it no authority to trade real money.
      </p>
      <p className="mt-1 text-xs text-link">
        {demo.max_entry_notional_usdt != null && <>Maximum entry size {num(demo.max_entry_notional_usdt)} USDT. </>}
        {demo.expires_at != null && <>Expires {formatInstant(demo.expires_at)}. </>}
        {demo.granted_by && <>Granted by {demo.granted_by}. </>}
        {demo.research_status_at_grant && <>Research status when granted: {readable(demo.research_status_at_grant)}.</>}
      </p>
    </div>
  );
}

function EntryPermission({ permission, orderSwitch, demoAccount }: {
  permission: Account['entry_permission'];
  orderSwitch: Account['order_switch'];
  demoAccount: boolean;
}) {
  const blockers = permission?.blockers ?? [];
  const before = permission?.reason_before_order_switch;
  const switchOn = demoAccount ? orderSwitch?.demo_orders_enabled : orderSwitch?.live_orders_enabled;
  return (
    <div className="mt-3 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">Order permissions</h4>
        {permission?.entries_allowed === true ? (
          <Badge className="border-green-500/30 bg-green-500/10 text-gain">Yes — entries allowed</Badge>
        ) : (
          <Badge className="border-amber-500/30 bg-amber-500/10 text-caution">
            {permission ? 'No — entries blocked' : 'Unknown — treated as blocked'}
          </Badge>
        )}
      </div>
      {permission?.summary && <p className="mt-2 text-sm">{permission.summary}</p>}
      {permission?.reason && <div className="mt-1 text-muted-foreground"><ReasonText reason={permission.reason} /></div>}

      {blockers.length > 0 && (
        <details className="mt-3 text-xs"><summary className="font-semibold">View blockers ({blockers.length})</summary>
          <ul className="mt-1 space-y-2">
            {blockers.map((blocker, index) => (
              <li key={`${blocker.code ?? 'blocker'}-${index}`} className="rounded bg-secondary p-2">
                <ReasonText reason={blocker} withSeverity />
              </li>
            ))}
          </ul>
        </details>
      )}

      {before && (
        <details className="mt-2 text-xs"><summary className="cursor-pointer text-link">Evaluation before order switch</summary>
          {typeof before === 'string' ? <p className="text-sm">{readable(before)}<Code>{before}</Code></p> : <ReasonText reason={before} />}
        </details>
      )}

      {orderSwitch && (
        <details className="mt-2 border-t border-border pt-2 text-xs text-muted-foreground"><summary className="cursor-pointer text-link">Server order settings</summary>
          <p>
            Order switch (configuration): demo orders {orderSwitch.demo_orders_enabled ? 'on' : 'off'} · real-money orders{' '}
            {orderSwitch.live_orders_enabled ? 'on' : 'off'}.
          </p>
          <p className="mt-0.5">
            {switchOn
              ? 'The switch for this account is on, but it does not by itself allow orders: the entry permission above decides.'
              : 'The switch for this account is off, so no order is sent even when an entry would otherwise be allowed.'}
          </p>
        </details>
      )}
    </div>
  );
}

function StopStatus({ stop }: { stop: ProtectiveStop | null | undefined }) {
  if (stop?.state === 'PLACED') {
    return <span className="text-gain">Stop placed{stop.trigger_price != null ? ` at ${num(stop.trigger_price)}` : ''}</span>;
  }
  if (stop?.state === 'UNVERIFIED') {
    return <span className="text-caution">Stop not verified{stop.detail && <Code>{stop.detail}</Code>}</span>;
  }
  return <span className="text-loss">No stop recorded{stop?.detail && <Code>{stop.detail}</Code>}</span>;
}

function PositionsTable({ positions }: { positions: Position[] | null | undefined }) {
  return (
    <div className="mt-3">
      <h4 className="text-sm font-semibold">Open positions</h4>
      {positions == null ? (
        <p className="mt-1 text-sm text-muted-foreground">Positions are not available.</p>
      ) : positions.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">No open positions.</p>
      ) : (
        <div className="mt-1 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-1 pr-3 font-medium">Symbol</th><th className="py-1 pr-3 font-medium">Side</th>
                <th className="py-1 pr-3 text-right font-medium">Quantity</th><th className="py-1 pr-3 text-right font-medium">Entry</th>
                <th className="py-1 pr-3 text-right font-medium">Mark</th><th className="py-1 pr-3 text-right font-medium">Unrealized PnL</th>
                <th className="py-1 pr-3 text-right font-medium">Leverage</th><th className="py-1 pr-3 text-right font-medium">Liquidation</th>
                <th className="py-1 font-medium">Protective stop</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {positions.map((position, index) => (
                <tr key={`${position.symbol ?? 'position'}-${position.side ?? ''}-${index}`}>
                  <td className="py-1.5 pr-3 font-medium">{position.symbol || '—'}</td>
                  <td className="py-1.5 pr-3">{position.side || '—'}</td>
                  <td className="py-1.5 pr-3 text-right font-mono">{num(position.quantity)}</td>
                  <td className="py-1.5 pr-3 text-right font-mono">{num(position.entry_price)}</td>
                  <td className="py-1.5 pr-3 text-right font-mono">{num(position.mark_price)}</td>
                  <td className={`py-1.5 pr-3 text-right font-mono ${signedClass(position.unrealized_pnl)}`}>{num(position.unrealized_pnl)}</td>
                  <td className="py-1.5 pr-3 text-right font-mono">{position.leverage != null ? `${num(position.leverage)}x` : '—'}</td>
                  <td className="py-1.5 pr-3 text-right font-mono">{num(position.liquidation_price)}</td>
                  <td className="py-1.5"><StopStatus stop={position.protective_stop} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function TradesTable({ trades }: { trades: Trade[] | null | undefined }) {
  return (
    <div className="mt-3">
      <h4 className="text-sm font-semibold">Recent trades</h4>
      {trades == null ? (
        <p className="mt-1 text-sm text-muted-foreground">Trades are not available.</p>
      ) : trades.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">No recent trades.</p>
      ) : (
        <div className="mt-1 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-1 pr-3 font-medium">Time</th><th className="py-1 pr-3 font-medium">Symbol</th>
                <th className="py-1 pr-3 font-medium">Side</th><th className="py-1 pr-3 text-right font-medium">Price</th>
                <th className="py-1 pr-3 text-right font-medium">Quantity</th><th className="py-1 pr-3 text-right font-medium">Realized PnL</th>
                <th className="py-1 pr-3 text-right font-medium">Fee</th><th className="py-1 font-medium">Type</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {trades.map((trade, index) => {
                const label = TRADE_LABEL[trade.label ?? ''];
                return (
                  <tr key={`${trade.time_ms ?? 't'}-${trade.symbol ?? ''}-${index}`}>
                    <td className="py-1.5 pr-3 whitespace-nowrap text-xs text-muted-foreground">{formatTime(trade.time_ms)}</td>
                    <td className="py-1.5 pr-3 font-medium">{trade.symbol || '—'}</td>
                    <td className="py-1.5 pr-3">{trade.side || '—'}{trade.leg && <span className="ml-1 text-xs text-muted-foreground">({readable(trade.leg).toLowerCase()})</span>}</td>
                    <td className="py-1.5 pr-3 text-right font-mono">{num(trade.price)}</td>
                    <td className="py-1.5 pr-3 text-right font-mono">{num(trade.quantity)}</td>
                    <td className={`py-1.5 pr-3 text-right font-mono ${signedClass(trade.realized_pnl)}`}>{num(trade.realized_pnl)}</td>
                    <td className="py-1.5 pr-3 text-right font-mono">{num(trade.commission)}</td>
                    <td className="py-1.5">
                      {label
                        ? <Badge className={label.className}>{label.label}</Badge>
                        : <Badge className="border-border/40 bg-secondary/10 text-muted-foreground">{trade.label ? readable(trade.label) : 'Unlabelled'}</Badge>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function AccountCard({ account }: { account: Account }) {
  const demoAccount = isDemoEnvironment(account.environment) && account.real_money !== true;
  const health = HEALTH[account.connection?.health ?? ''];
  const bots = account.bot?.bots ?? [];
  const evaluation = account.last_evaluation;
  return (
    <div className="rounded-lg border border-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">
          {account.exchange ? readable(account.exchange) : 'Unknown exchange'}
          
        </h3>
        <EnvironmentBadge account={account} />
      </div>

      <ExperimentalDemoNotice demo={account.experimental_demo} />

      <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3 items-start">
        <Tile title="Exchange connection">
          <div role="status">
            <Badge className={health?.className ?? 'border-border/40 bg-secondary/10 text-muted-foreground'}>{health?.label ?? 'Unknown'}</Badge>
            
          </div>
          <p className="text-xs text-muted-foreground">Last account read {formatAge(account.connection?.last_read_age_seconds)}</p>
          {account.connection?.health !== 'CONNECTED' && account.connection?.problem && <ReasonText reason={account.connection.problem} />}
        </Tile>

        <Tile title="Bot">
          <p className="font-medium">
            {account.bot?.running ? 'Running' : account.bot?.running === false ? 'Not running' : 'Status unknown'}
          </p>
          <p className="text-xs text-muted-foreground">
            Automatic trading {account.bot?.auto_trading_enabled ? 'enabled' : account.bot?.auto_trading_enabled === false ? 'disabled' : 'unknown'}
            {' · '}Last engine cycle {formatAge(account.bot?.engine_last_cycle_age_seconds)}
          </p>
          {bots.length > 0 ? (
            <ul className="text-xs">
              {bots.map((bot) => (
                <li key={bot.id}>
                  <AppLink to={`/dashboard/bots/${bot.id}`} className="text-link hover:underline">View bot</AppLink>
                  <span className="text-muted-foreground"> · {readable(bot.status)} · {bot.mode === 'paper' ? 'simulated (paper)' : 'places orders on this account'}</span>
                  <Code>{bot.id}</Code>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">{account.bot ? 'No bot is assigned to this account.' : 'Bot information is not available.'}</p>
          )}
        </Tile>

        <Tile title="Last strategy evaluation">
          {evaluation ? (
            <>
              <p className="font-medium">{readable(evaluation.result)}</p>
              <p className="text-xs text-muted-foreground">
                {formatTime(evaluation.evaluated_at_ms)}
                {evaluation.symbol && ` · ${evaluation.symbol}${evaluation.side ? ` ${evaluation.side}` : ''}`}
                {evaluation.orders_submitted === true ? ' · order submitted' : evaluation.orders_submitted === false ? ' · no order submitted' : ''}
              </p>
              <ReasonText reason={evaluation.reason} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">No evaluation recorded yet.</p>
          )}
        </Tile>
      </div>

      <EntryPermission permission={account.entry_permission} orderSwitch={account.order_switch} demoAccount={demoAccount} />
      <details open={!!account.open_positions?.length} className="mt-3 text-sm"><summary className="cursor-pointer text-link">Positions &amp; trades · {account.open_positions?.length ?? "—"} open</summary><PositionsTable positions={account.open_positions} /><TradesTable trades={account.recent_trades} /></details>
    </div>
  );
}

// ---------------------------------------------------------------- panel

/** Customer trading status. Raw configuration and broker payloads belong in operator diagnostics. */
export function CatiTrading({ setup = false }: {setup?: boolean} = {}) {
  const query = useQuery<DashboardState>({
    queryKey: ['cati-dashboard'],
    queryFn: async ({signal}) => (await apiClient.get<DashboardState>('/api/v1/cati/runtime/dashboard', {signal})).data,
    retry: false,
    refetchInterval: 5000,
  });
  const state = query.isError ? undefined : query.data;
  const accounts = state?.accounts ?? [];

  if (setup && state && Array.isArray(state.accounts) && !accounts.length && state.real_money_trading_possible === false) {
    return <section className="md-card md-signal" aria-label="Market signal">
      <div className="signal-heading"><h2>Strategy signal</h2><AppLink className="text-link" to="/dashboard/signals">All signals</AppLink></div>
      <div className="mt-2 text-xs text-muted-foreground">Analysis only · Real orders disabled</div>
      <SignalPanel signal={state.latest_signal} strategy={state.strategy}/>
    </section>;
  }
  return (
    <section className="rounded-xl border border-border bg-card p-4 text-foreground" aria-label="Bot trading status">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Bot trading status</h2>

        </div>
        <AppLink className="rounded-lg border border-border px-3 py-2 text-sm hover:bg-secondary" to="/dashboard/bots">My bots</AppLink>
      </div>

      {query.isPending && <p className="mt-4 text-sm" role="status">Checking trading status…</p>}
      {query.isError && (
        <p className="mt-4 text-sm text-loss" role="alert">
          Trading status is unavailable. Real-money trading may still be active.{" "}
          <button className="underline" disabled={query.isFetching} onClick={() => query.refetch()}>Retry status</button>
        </p>
      )}

      {state && (
        <>
          <div className="mt-4" role="status">
            {state.real_money_trading_possible === false ? (
              <Badge className="border-blue-500/30 bg-blue-500/10 text-link">No account can trade real money</Badge>
            ) : state.real_money_trading_possible === true ? (
              <Badge className="border-red-500/40 bg-red-600 text-white">Real-money trading is possible on a LIVE account</Badge>
            ) : (
              <Badge className="border-amber-500/30 bg-amber-500/10 text-caution">Real-money status unknown — treat as real money</Badge>
            )}
          </div>

          <div className="mt-3">
            <h3 className="mb-2 text-sm font-semibold">Latest strategy signal</h3>
            <SignalPanel signal={state.latest_signal} strategy={state.strategy}/>
          </div>

          {accounts.length === 0 ? (
            <div className="mt-4 rounded-lg border border-amber-500/20 p-4">
              <p className="text-sm text-caution">No connected trading accounts are reported by the engine.</p>
              <AppLink className="mt-2 inline-block text-sm font-medium text-link hover:underline" to="/dashboard/brokers">
                Check broker connections
              </AppLink>
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              {accounts.map((account) => <AccountCard key={account.account_id} account={account} />)}
            </div>
          )}

          {state.generated_at_ms != null && (
            <p className="mt-3 text-xs text-muted-foreground">Updated {formatTime(state.generated_at_ms)}</p>
          )}
        </>
      )}
    </section>
  );
}
