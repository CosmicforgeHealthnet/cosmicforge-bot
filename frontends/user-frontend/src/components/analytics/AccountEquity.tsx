import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  CartesianGrid,
  LineChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "@/api/client";

export function AccountEquity({ botId }: { botId: string }) {
  const [limit, setLimit] = useState(200);
  const query = useQuery({
    queryKey: ["cati", botId, "equity"],
    queryFn: () => api.getCatiBotEquity(botId),
    refetchInterval: 60000,
  });
  if (query.isLoading) return <p role="status">Loading equity history…</p>;
  if (query.isError)
    return (
      <p role="alert">
        Account history unavailable.{" "}
        <button onClick={() => query.refetch()}>Retry</button>
      </p>
    );
  const points = query.data?.points?.slice(-limit) ?? [];
  const asset = points[0]?.asset;
  if (
    !asset ||
    !points.some((p) => p.equity != null) ||
    points.some((p) => p.asset !== asset)
  )
    return <p>No comparable account equity observations available.</p>;
  const data = points.map((p) => ({
    time: new Date(p.observed_at).toLocaleString(),
    amount: p.equity == null ? null : Number(p.equity),
  }));
  return (
    <section className="min-w-0 space-y-3">
      <h3>Broker account equity · {asset}</h3>
      <p className="text-sm">
        Includes all account activity. Local time.{" "}
        {query.data?.latest?.stale && "Latest observation is stale."}
      </p>
      <select
        aria-label="Equity sample size"
        value={limit}
        onChange={(e) => setLimit(Number(e.target.value))}
      >
        {[50, 200, 2000].map((n) => (
          <option key={n} value={n}>
            Last {n} observations
          </option>
        ))}
      </select>
      <ResponsiveContainer width="100%" height={230}>
        <LineChart data={data}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis
            dataKey="time"
            minTickGap={45}
            stroke="var(--muted)"
            fontSize={11}
          />
          <YAxis
            width="auto"
            domain={["auto", "auto"]}
            stroke="var(--muted)"
            fontSize={12}
          />
          <Tooltip
            contentStyle={{
              background: "var(--panel)",
              borderColor: "var(--line)",
            }}
          />
          <Line
            dataKey="amount"
            name={asset}
            stroke="var(--cf-link)"
            strokeWidth={2}
            dot={data.length === 1}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
      <details>
        <summary>View {points.length} observations</summary>
        <div className="max-h-64 overflow-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th>Local time</th>
                <th>Equity ({asset})</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p, i) => (
                <tr key={i}>
                  <td>{data[i].time}</td>
                  <td className="text-right">{p.equity ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
