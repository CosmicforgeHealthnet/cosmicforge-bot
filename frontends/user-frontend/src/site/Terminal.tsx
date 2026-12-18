import { useState } from "react";
import {
  Activity,
  Bot,
  ShieldCheck,
  Radio,
  CircleCheck,
  Link2,
  Bitcoin,
  ChartCandlestick,
} from "lucide-react";

import { CommandBar } from "@/components/Dashboard/CommandBar";
const views = [
  {
    title: "BTC / USDT",
    value: "67,842.50",
    feed: "Automation activity",
    events: [
      "CATI signal detected",
      "Risk checks passed",
      "Demo order filled",
      "Broker connected",
    ],
  },
  {
    title: "Allocated capital",
    value: "2,500 USDT",
    feed: "Portfolio monitor",
    events: [
      "Exposure updated",
      "Daily limit checked",
      "Position synchronized",
      "Balance refreshed",
    ],
  },
  {
    title: "Orders evaluated",
    value: "128",
    feed: "Execution monitor",
    events: [
      "Signal evaluated",
      "Entry blocked by limit",
      "Order reconciled",
      "Session synchronized",
    ],
  },
];
const icons = [Radio, ShieldCheck, CircleCheck, Link2];
const ranges = ["1H", "4H", "1D", "1W"];
function Chart({ range, view }: { range: number; view: number }) {
  const count = 96;
  const points = Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1),
      k = range * 2 + view;
    return (
      183 -
      126 * t +
      22 * Math.sin(16 * t + k) +
      12 * Math.cos(39 * t + 2 * k) +
      8 * Math.sin(i * 1.35) +
      6 * Math.cos(i * 3.5) +
      10 * Math.sin(28 * t + k)
    );
  });
  const last = points[count - 1];
  return (
    <svg
      className="plot"
      viewBox="0 0 760 250"
      preserveAspectRatio="none"
      role="img"
      aria-label={"Sample " + views[view].title + " chart, " + ranges[range]}
    >
      {Array.from({ length: 6 }, (_, i) => (
        <path
          key={i}
          d={"M0 " + (15 + i * 44) + "h760"}
          stroke="var(--line)"
          strokeDasharray="3 4"
        />
      ))}
      {points.map((y, i) => {
        const prev = points[i - 1] ?? y + 6,
          x = i * 8,
          up = y < prev;
        const color = view
          ? "#4388ff"
          : up
            ? "var(--positive)"
            : "var(--negative)";
        return (
          <g key={i} fill={color}>
            <rect
              x={x - 2}
              y={250 - Math.abs(y - prev) * 1.3 - 6}
              width="5"
              height={Math.abs(y - prev) * 1.3 + 6}
              opacity=".3"
            />
            {view === 0 && (
              <>
                <path
                  d={
                    "M" +
                    x +
                    " " +
                    (Math.min(prev, y) - 5 - (i % 8)) +
                    " V" +
                    (Math.max(prev, y) + 3 + (i % 11))
                  }
                  stroke={color}
                />
                <rect
                  x={x - 2.6}
                  y={Math.min(y, prev)}
                  width="5.2"
                  height={Math.max(1, Math.abs(y - prev))}
                />
              </>
            )}
          </g>
        );
      })}
      <polyline
        fill="none"
        stroke="#4388ff"
        strokeWidth="2"
        points={points
          .map(
            (_, i) =>
              i * 8 +
              "," +
              points
                .slice(Math.max(0, i - 8), i + 1)
                .reduce((a, b) => a + b, 0) /
                Math.min(i + 1, 9),
          )
          .join(" ")}
      />
      <path
        d={"M0 " + last + "h760"}
        stroke="var(--positive)"
        strokeDasharray="5 4"
      />
    </svg>
  );
}
export function Terminal() {
  const [view, setView] = useState(0),
    [range, setRange] = useState(1);
  const data = views[view];
  return (
    <div
      className="terminal"
      id="platform"
      role="region"
      aria-label="Interactive platform preview"
    >
      <CommandBar selected={view} preview={setView} />
      <div className="screens">
        <section className="chart">
          <div className="pair">
            {view === 0 ? (
              <Bitcoin className="coin" size={29} />
            ) : (
              <ChartCandlestick />
            )}
            <b>{data.title}</b>
            {view === 0 && <small>Perpetual</small>}
            <div className="ranges">
              {ranges.map((r, i) => (
                <button
                  onClick={() => setRange(i)}
                  aria-pressed={range === i}
                  key={r}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
          <div className="quote">
            {data.value} {view === 0 && <span>USDT</span>}
          </div>
          <Chart range={range} view={view} />
        </section>
        <section className="feed">
          <h3>
            <Activity size={18} />
            {data.feed}
          </h3>
          <div className="bot">
            <Bot size={19} /> CATI <span>Running</span>
          </div>
          {data.events.map((event, i) => {
            const Icon = icons[i];
            return (
              <div key={event} className="event">
                <Icon size={16} />
                {event}
                <time>
                  14:{32 - i}:0{i}
                </time>
              </div>
            );
          })}
        </section>
      </div>
    </div>
  );
}
