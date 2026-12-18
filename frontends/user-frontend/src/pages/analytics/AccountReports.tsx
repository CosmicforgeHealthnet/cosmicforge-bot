import { ReportExplorer } from "./ReportExplorer";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, BrokerAccount } from "@/api/client";
import { ReportsAPI } from "@/api/reports";
import { EquityCurve } from "@/components/analytics/EquityCurve";

function value(n?: number | null) {
  return typeof n === "number" && Number.isFinite(n)
    ? n.toLocaleString(undefined, { maximumFractionDigits: 8 })
    : "—";
}
export function AccountReports() {
  const accounts = useQuery({
    queryKey: ["broker-accounts"],
    queryFn: api.getBrokerAccounts,
  });
  const [selection, select] = useState("");
  const [interval, group] = useState("daily");
  const [days, period] = useState(30);
  const list: BrokerAccount[] = accounts.data?.accounts ?? [];
  const account = list.find((a) => a.id === selection) ?? list[0];
  const params = { broker_account_id: account?.id, days };
  const series = useQuery({
    queryKey: ["account-series", params, interval],
    queryFn: () => ReportsAPI.getTimeSeriesPerformance({ ...params, interval }),
    enabled: !!account,
  });
  const drawdown = useQuery({
    queryKey: ["account-drawdown", params],
    queryFn: () => ReportsAPI.getMaxDrawdown(params),
    enabled: !!account,
  });
  const symbols = useQuery({
    queryKey: ["account-symbols", params],
    queryFn: () => ReportsAPI.getSymbolPerformance(params),
    enabled: !!account,
  });
  if (accounts.isError)
    return (
      <button onClick={() => accounts.refetch()}>
        Accounts unavailable. Retry
      </button>
    );
  if (!account)
    return (
      <p role="status">
        {accounts.isLoading
          ? "Checking accounts…"
          : "No broker accounts available for reporting."}
      </p>
    );
  const dd = drawdown.data;
  const points = series.data?.data;
  const currency = series.data?.currency;
  return (
    <div className="space-y-5">
      <section className="cx-box">
        <div className="flex flex-wrap gap-3">
          <select
            aria-label="Reporting account"
            className="p-2"
            value={account.id}
            onChange={(e) => select(e.target.value)}
          >
            {list.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label || a.broker_id} · {a.environment || "Unverified"} ·{" "}
                {a.id.slice(-5)}
              </option>
            ))}
          </select>
          <select
            aria-label="Report period"
            value={days}
            className="p-2"
            onChange={(e) => period(Number(e.target.value))}
          >
            {[7, 30, 90, 365].map((n) => (
              <option key={n} value={n}>
                {n} days
              </option>
            ))}
          </select>
          <select
            aria-label="Group results"
            value={interval}
            className="capitalize p-2"
            onChange={(e) => group(e.target.value)}
          >
            {["daily", "weekly", "monthly"].map((i) => (
              <option key={i}>{i}</option>
            ))}
          </select>
        </div>
        <h2>Cumulative realized P&amp;L {currency && "· " + currency}</h2>
        {series.isError ? (
          <button onClick={() => series.refetch()}>
            Performance unavailable. Retry
          </button>
        ) : series.isLoading ? (
          <p>Loading results…</p>
        ) : !points?.length ? (
          <p>No recorded fills in this period.</p>
        ) : (
          <>
            <p>
              {value(series.data?.total_pnl)} {currency} · {points.length}{" "}
              periods with recorded fills · before fees
            </p>
            <div className="min-w-0">
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={points}>
                  <CartesianGrid stroke="var(--line)" vertical={false} />
                  <XAxis
                    dataKey="period"
                    stroke="var(--muted)"
                    minTickGap={45}
                    fontSize={12}
                  />
                  <YAxis width="auto" fontSize={12} stroke="var(--muted)" />
                  <ReferenceLine y={0} stroke="var(--muted)" />
                  <Tooltip
                    contentStyle={{
                      background: "var(--panel)",
                      borderColor: "var(--line)",
                    }}
                  />
                  <Line
                    dataKey="cumulative_pnl"
                    name="Realized P&L"
                    stroke="var(--cf-link)"
                    strokeWidth={2}
                    dot={points.length === 1}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <details>
              <summary>Period results</summary>
              <div className="overflow-auto max-h-72">
                <table className="w-full text-right">
                  <thead>
                    <tr>
                      <th>Period</th>
                      <th>Fills</th>
                      <th>Realized</th>
                      <th>Cumulative</th>
                    </tr>
                  </thead>
                  <tbody>
                    {points.map((p) => (
                      <tr key={p.period}>
                        <td>{p.period}</td>
                        <td>{p.trade_count}</td>
                        <td>{value(p.period_pnl)}</td>
                        <td>{value(p.cumulative_pnl)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        )}
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="cx-box content-start">
          <h2>Maximum drawdown</h2>
          {drawdown.isError ? (
            <button onClick={() => drawdown.refetch()}>
              Drawdown unavailable. Retry
            </button>
          ) : drawdown.isLoading ? (
            <p>Checking equity…</p>
          ) : dd?.peak_timestamp && dd.trough_timestamp ? (
            <>
              <strong className="text-3xl">
                {value(dd.max_drawdown_pct)}%
              </strong>
              <p>
                {value(dd.max_drawdown_value)} {dd.currency} ·{" "}
                {new Date(dd.peak_timestamp).toLocaleString()} to{" "}
                {new Date(dd.trough_timestamp).toLocaleString()} (local)
              </p>
            </>
          ) : (
            <p>No peak and trough reported for this period.</p>
          )}
        </section>
        <section className="cx-box content-start">
          <h2>Activity by instrument</h2>
          {symbols.isError ? (
            <button onClick={() => symbols.refetch()}>
              Instruments unavailable. Retry
            </button>
          ) : symbols.isLoading ? (
            <p>Checking instruments…</p>
          ) : !symbols.data?.symbols?.length ? (
            <p>No instrument results available.</p>
          ) : (
            <div className="overflow-auto max-h-72">
              <table className="w-full text-right">
                <thead>
                  <tr>
                    <th>Symbol</th>
                    <th>Trades</th>
                    <th>Win rate</th>
                  </tr>
                </thead>
                <tbody>
                  {symbols.data.symbols.map((s) => (
                    <tr key={s.symbol}>
                      <td>{s.symbol}</td>
                      <td>{s.trade_count}</td>
                      <td>{value(s.win_rate)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
      <ReportExplorer
        key={`reports:${account.id}:${days}`}
        id={account.id}
        days={days}
      />
      <EquityCurve
        key={`equity:${account.id}:${days}`}
        brokerAccountId={account.id}
        defaultDays={days}
      />
    </div>
  );
}
