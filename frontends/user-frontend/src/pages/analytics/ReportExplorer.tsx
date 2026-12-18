import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import { api } from "@/api/client";
import { ReportsAPI as reports } from "@/api/reports";

const options = {
  drawdown: "Drawdown history",
  equity: "Equity snapshots",
  latest: "Latest balance",
  current: "Current drawdown",
  periods: "Recovery periods",
  realized: "Closed P&L",
  open: "Open P&L",
  total: "Combined P&L",
  summary: "Trading summary",
  win: "Win rate",
  extremes: "Best and worst fills · all time",
  sharpe: "Sharpe ratio",
  benchmark: "Benchmark comparison",
  breakdown: "P&L by symbol · all accounts",
};
type Report = keyof typeof options;
type Row = (string | number | null | undefined)[];
type Result = {
  columns: string[];
  rows: Row[];
  note?: string;
  chart?: { timestamp: string; value: number }[];
};
async function load(
  report: Report,
  id: string,
  days: number,
  symbol: string,
): Promise<Result> {
  const account = { broker_account_id: id },
    period = { ...account, days };
  const metrics = (rows: Row[], note?: string) => ({
    columns: ["Metric", "Value"],
    rows,
    note,
  });
  const empty = (note?: string) => metrics([], note);
  const range = days === 365 ? "ALL" : days + "d";
  switch (report) {
    case "equity": {
      const d = await api.getAnalyticsEquityCurve(range, id);
      return {
        columns: ["Time", "Equity", "Unrealized P&L"],
        rows: d.equity_curve.map((p) => [
          p.timestamp,
          p.equity,
          p.unrealized_pnl,
        ]),
        chart: d.equity_curve.map((p) => ({
          timestamp: p.timestamp,
          value: p.equity,
        })),
        note: d.metadata.currency,
      };
    }
    case "drawdown": {
      const d = await api.getAnalyticsDrawdown(range, id);
      return {
        columns: ["Time", "Drawdown %", "Peak equity", "Equity"],
        rows: d.drawdown_series.map((p) => [
          p.timestamp,
          p.drawdown_percent,
          p.peak_equity,
          p.equity,
        ]),
        chart: d.drawdown_series.map((p) => ({
          timestamp: p.timestamp,
          value: p.drawdown_percent,
        })),
        note: "Percentage below the running high within the period.",
      };
    }
    case "latest": {
      const d = (await api.getLatestEquity()).accounts.find(
        (a) => a.broker_account_id === id,
      );
      return d
        ? metrics(
            [
              ["Equity", d.equity],
              ["Wallet", d.wallet_balance],
              ["Available", d.available_balance],
              ["Margin in use", d.margin_used],
              ["Unrealized P&L", d.unrealized_pnl],
            ],
            d.currency + " · " + d.timestamp,
          )
        : empty();
    }
    case "current": {
      const d = await reports.getCurrentDrawdown(account);
      return d.peak_timestamp
        ? metrics(
            [
              ["Drawdown %", d.current_drawdown_pct],
              ["Current equity", d.current_equity],
              ["Peak equity", d.peak_equity],
              ["Days below peak", d.days_in_drawdown],
            ],
            d.currency + " · Peak " + d.peak_timestamp,
          )
        : empty();
    }
    case "periods": {
      const d = await reports.getDrawdownPeriods(period);
      return {
        columns: ["Peak", "Trough", "Drawdown %", "Recovered"],
        rows: d.periods.map((p) => [
          p.peak_timestamp,
          p.trough_timestamp,
          p.max_drawdown_pct,
          p.recovered ? p.recovery_timestamp : "Open",
        ]),
      };
    }
    case "realized": {
      const d = await reports.getRealizedPnL(period);
      return d.trade_count
        ? metrics(
            [
              ["Closed fills", d.trade_count],
              ["P&L", d.total_pnl],
              ["Fees", d.total_fees],
              ["Net", d.net_pnl],
            ],
            d.currency,
          )
        : empty();
    }
    case "open": {
      const d = (await reports.getUnrealizedPnL(account)).accounts.find(
        (a) => a.broker_account_id === id,
      );
      return d
        ? metrics(
            [["Unrealized P&L", d.unrealized_pnl]],
            d.currency + " · " + d.timestamp,
          )
        : empty();
    }
    case "total": {
      const [d, snapshots] = await Promise.all([
        reports.getTotalPnL(period),
        reports.getUnrealizedPnL(account),
      ]);
      const snapshot = snapshots.accounts.find(
        (a) => a.broker_account_id === id,
      );
      if (!snapshot || snapshot.currency !== d.currency)
        return empty("A matching open P&L snapshot is required.");
      return metrics(
        [
          ["Realized", d.realized_pnl],
          ["Current unrealized", d.unrealized_pnl],
          ["Fees", d.total_fees],
          ["Combined net", d.net_total_pnl],
        ],
        d.currency + " · Open positions as of " + snapshot.timestamp,
      );
    }
    case "summary": {
      const d = await reports.getTradeSummary(period);
      return d.total_trades
        ? metrics(
            [
              ["Trades", d.total_trades],
              ["Profitable", d.winning_trades],
              ["Losing", d.losing_trades],
              ["Average win", d.avg_win],
              ["Average loss", d.avg_loss],
              ["Profit factor", d.profit_factor],
            ],
            d.currency,
          )
        : empty();
    }
    case "win": {
      const d = await reports.getWinRate(period);
      return d.total_trades
        ? metrics([
            ["Trades", d.total_trades],
            ["Win rate %", d.win_rate],
          ])
        : empty();
    }
    case "extremes": {
      const d = await reports.getBestWorstTrades({ ...account, limit: 5 });
      return {
        columns: ["Group", "Time", "Symbol", "Side", "Realized P&L"],
        rows: [
          ...d.best_trades.map((p) => [
            "Best",
            p.timestamp,
            p.symbol,
            p.side,
            p.realized_pnl,
          ]),
          ...d.worst_trades.map((p) => [
            "Worst",
            p.timestamp,
            p.symbol,
            p.side,
            p.realized_pnl,
          ]),
        ],
      };
    }
    case "breakdown": {
      const d = await reports.getPnLBreakdown({ days, group_by: "symbol" });
      return {
        columns: ["Symbol", "Closed fills", "Net P&L", "Fees"],
        rows: d.breakdown.map((p) => [
          p.symbol,
          p.trade_count,
          p.net_pnl,
          p.total_fees,
        ]),
        note: "All accounts · " + d.currency,
      };
    }
    case "sharpe": {
      const d = await reports.getSharpeRatio(period);
      return d.data_quality_flag === "ok" && d.sample_size > 1
        ? metrics([
            ["Sharpe ratio", d.value],
            ["Observations", d.sample_size],
          ])
        : empty("Insufficient daily returns for a reliable estimate.");
    }
    case "benchmark": {
      const d = await reports.getBenchmarkComparison({
        ...period,
        benchmark_symbol: symbol,
      });
      if (d.warning || d.benchmark_symbol !== symbol)
        return empty("No reliable comparison for this selection.");
      return metrics(
        [
          ["Account return %", d.bot_return_pct],
          [symbol + " return %", d.benchmark_return_pct],
          ["Difference (percentage points)", d.outperformance_pct],
        ],
        "The reporting service may use execution prices when benchmark prices are missing.",
      );
    }
  }
}

export function ReportExplorer({ id, days }: { id: string; days: number }) {
  const [report, setReport] = useState<Report>("drawdown");
  const [symbol, select] = useState("");
  const [page, go] = useState(0);
  const choices = useQuery({
    queryKey: ["report-benchmarks"],
    queryFn: reports.getAvailableBenchmarks,
    enabled: report === "benchmark",
  });
  const benchmark =
    choices.data?.benchmarks.find((b) => b.symbol === symbol)?.symbol ||
    choices.data?.benchmarks[0]?.symbol ||
    "";
  const query = useQuery({
    queryKey: ["report-detail", id, report, days, benchmark],
    queryFn: () => load(report, id, days, benchmark),
    enabled: report !== "benchmark" || !!benchmark,
    retry: false,
  });
  const d = query.data;
  const chart = d?.chart;
  const size = 25;
  const count = d?.rows.length ?? 0;
  const start = Math.min(page, Math.max(0, Math.ceil(count / size) - 1)) * size;
  const current = ["latest", "current", "open"].includes(report);
  return (
    <section className="cx-box min-w-0 space-y-4">
      <h2 className="text-xl font-semibold">Explore reports</h2>
      <div className="flex flex-wrap gap-3">
        <select
          aria-label="Detailed report"
          className="max-w-full p-2"
          value={report}
          onChange={(e) => {
            setReport(e.target.value as Report);
            go(0);
          }}
        >
          {Object.entries(options).map(([key, title]) => (
            <option key={key} value={key}>
              {title}
            </option>
          ))}
        </select>
        {report === "benchmark" && benchmark && (
          <select
            aria-label="Benchmark"
            value={benchmark}
            className="max-w-full p-2"
            onChange={(e) => select(e.target.value)}
          >
            {choices.data?.benchmarks.map((b) => (
              <option key={b.symbol} value={b.symbol}>
                {b.name} · {b.symbol}
              </option>
            ))}
          </select>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        {current
          ? "Latest available snapshot"
          : report === "extremes" ||
              (["drawdown", "equity"].includes(report) && days === 365)
            ? "All available history"
            : days + " days"}{" "}
        {d?.note && " · " + d.note}
      </p>
      {report === "benchmark" && !benchmark ? (
        choices.isError ? (
          <button onClick={() => choices.refetch()}>
            Benchmarks unavailable. Retry
          </button>
        ) : (
          <p role="status">
            {choices.isPending
              ? "Loading benchmarks…"
              : "No benchmarks available."}
          </p>
        )
      ) : query.isError ? (
        <button className="text-link underline" onClick={() => query.refetch()}>
          Report unavailable. Retry
        </button>
      ) : !d ? (
        <p role="status">Loading report…</p>
      ) : !count ? (
        <p role="status">No report data available.</p>
      ) : (
        <>
          {chart && chart.length > 1 && (
            <div className="h-56 min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chart} accessibilityLayer>
                  <CartesianGrid stroke="var(--line)" vertical={false} />
                  <XAxis
                    dataKey="timestamp"
                    minTickGap={48}
                    tickFormatter={(v) => String(v).slice(0, 10)}
                  />
                  <YAxis width={72} domain={["auto", "auto"]} />
                  <Tooltip
                    contentStyle={{
                      background: "var(--panel)",
                      color: "var(--ink)",
                    }}
                  />
                  <Line
                    type="linear"
                    name={report === "equity" ? "Equity" : "Drawdown %"}
                    dataKey="value"
                    stroke={
                      report === "equity" ? "var(--blue)" : "var(--negative)"
                    }
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
          <div
            className="max-h-80 overflow-auto"
            role="region"
            aria-label="Report values"
            tabIndex={0}
          >
            <table className="w-full whitespace-nowrap text-left text-sm tabular-nums">
              <caption className="sr-only">{options[report]}</caption>
              <thead>
                <tr>
                  {d.columns.map((h) => (
                    <th key={h} className="p-2" scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.rows.slice(start, start + size).map((row, i) => (
                  <tr key={i} className="border-t border-border">
                    {row.map((v, j) => (
                      <td key={j} className="p-2">
                        {typeof v === "number"
                          ? Number.isFinite(v)
                            ? v.toLocaleString(undefined, {
                                maximumSignificantDigits: 12,
                              })
                            : "—"
                          : (v ?? "—")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {count > size && (
            <div className="flex flex-wrap justify-between gap-2">
              <button disabled={!start} onClick={() => go(start / size - 1)}>
                Previous
              </button>
              <span aria-live="polite">
                {start + 1}–{Math.min(count, start + size)} of {count}
              </span>
              <button
                disabled={start + size >= count}
                onClick={() => go(start / size + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
