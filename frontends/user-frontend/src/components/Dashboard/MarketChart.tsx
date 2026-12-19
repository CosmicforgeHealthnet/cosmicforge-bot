import { useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { CandlestickChart, ChartSpline, RefreshCw } from "lucide-react";
import {
  markets,
  ranges,
  readBars,
  type Bar,
  type Market,
  type RangeKey,
} from "@/lib/marketBars";

const symbols = Object.keys(markets) as Market[];
const labels = { BTC: "Bitcoin", ETH: "Ethereum", SOL: "Solana", XRP: "XRP" };
const prices = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const price = (n: number) => (n < 10 ? n.toFixed(4) : prices.format(n));
const pct = (n: number) => (n > 0 ? "+" : "") + n.toFixed(2) + "%";
const change = (bars: Bar[]) =>
  (bars[bars.length - 1].close / bars[0].open - 1) * 100;
function quote(symbol: Market, range: RangeKey) {
  return {
    queryKey: ["market-ohlc", symbol, range],
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      const response = await fetch(
        `/api/market?symbol=${symbol}&range=${range}`,
        { credentials: "omit", signal },
      );
      if (!response.ok) throw Error("Quotes unavailable");
      const data = await response.json();
      const now = Date.now();
      if (
        !Number.isFinite(data.observedAt) ||
        Math.abs(data.observedAt - now) > 180_000
      )
        throw Error("Delayed prices");
      return {
        bars: readBars(data.rows, range, now),
        at: Number(data.observedAt),
      };
    },
    staleTime: 45_000,
    refetchInterval: 60_000,
    retry: 1,
  };
}

function Spark({ bars }: { bars: Bar[] }) {
  const close = bars.map((b) => b.close),
    min = Math.min(...close),
    span = Math.max(...close) - min || 1;
  return (
    <svg
      viewBox="0 0 106 38"
      className="md-spark"
      aria-hidden="true"
      preserveAspectRatio="none"
    >
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        points={close
          .map(
            (c, i) =>
              `${(i * 106) / (close.length - 1)},${35 - (32 * (c - min)) / span}`,
          )
          .join(" ")}
      />
    </svg>
  );
}

function Plot({
  bars,
  candles,
  range,
  symbol,
}: {
  bars: Bar[];
  candles: boolean;
  range: RangeKey;
  symbol: Market;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const count = bars.length,
    at = Math.min(hover ?? count - 1, count - 1),
    bar = bars[at];
  const high = Math.max(...bars.map((b) => b.high)),
    low = Math.min(...bars.map((b) => b.low));
  const span = high - low || high * 0.01,
    top = high + span * 0.07,
    scale = span * 1.14;
  const maxVol = Math.max(...bars.map((b) => b.volume)) || 1;
  const x = (i: number) => (1000 * (i + 0.5)) / count;
  const y = (p: number) => (200 * (top - p)) / scale;
  const path = bars
    .map((b, i) => `${i ? "L" : "M"}${x(i)} ${y(b.close)}`)
    .join(" ");
  const date = (n: number) =>
    new Date(n).toLocaleString(
      undefined,
      range === "1D"
        ? { hour: "2-digit", minute: "2-digit", hour12: false }
        : { month: "short", day: "numeric" },
    );
  return (
    <div className="md-plot">
      <div className="md-ohlc" aria-live="off">
        <span>
          {new Date(bar.time).toLocaleString(undefined, {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
        {(["open", "high", "low", "close"] as const).map((k) => (
          <span key={k}>
            {k[0].toUpperCase()} <b>{price(bar[k])}</b>
          </span>
        ))}
        <span>
          Vol{" "}
          <b>
            {bar.volume.toLocaleString(undefined, {
              maximumSignificantDigits: 4,
            })}
          </b>{" "}
          {symbol}
        </span>
      </div>
      <div className="md-graph">
        <div
          className="md-draw"
          role="slider"
          aria-label={symbol + " spot price history in USD"}
          tabIndex={0}
          aria-valuemin={0}
          aria-valuemax={count - 1}
          aria-valuenow={at}
          aria-valuetext={
            new Date(bar.time).toLocaleString() + " close $" + price(bar.close)
          }
          onKeyDown={(e) => {
            if (
              ["ArrowRight", "ArrowLeft", "Home", "End", "Escape"].includes(
                e.key,
              )
            ) {
              e.preventDefault();
              setHover(
                e.key === "Escape"
                  ? null
                  : e.key === "Home"
                    ? 0
                    : e.key === "End"
                      ? count - 1
                      : Math.max(
                          0,
                          Math.min(
                            count - 1,
                            at + (e.key === "ArrowLeft" ? -1 : 1),
                          ),
                        ),
              );
            }
          }}
          onBlur={() => setHover(null)}
          onPointerLeave={() => setHover(null)}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            setHover(
              Math.max(
                0,
                Math.min(
                  count - 1,
                  Math.floor((count * (e.clientX - box.left)) / box.width),
                ),
              ),
            );
          }}
        >
          <svg
            viewBox="0 0 1000 250"
            width="100%"
            height="100%"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="md-fill" x1="0" x2="0" y1="0" y2="1">
                <stop stopColor="#377dff" stopOpacity=".4" />
                <stop offset="1" stopColor="#377dff" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0, 50, 100, 150, 200, 249].map((v) => (
              <path
                key={v}
                d={`M0 ${v} H1000`}
                stroke="var(--line)"
                strokeDasharray="5 6"
              />
            ))}
            {bars.map((b, i) => {
              const vol = (b.volume / maxVol) * 38;
              return (
                <g
                  key={b.time}
                  fill={
                    b.close >= b.open ? "var(--positive)" : "var(--negative)"
                  }
                >
                  <rect
                    x={x(i) - 360 / count}
                    width={720 / count}
                    y={249 - vol}
                    height={vol}
                    opacity=".42"
                  />
                  {candles && (
                    <>
                      <rect
                        x={x(i) - 0.6}
                        width={1.2}
                        y={y(b.high)}
                        height={Math.max(1, y(b.low) - y(b.high))}
                      />
                      <rect
                        x={x(i) - 345 / count}
                        width={690 / count}
                        y={y(Math.max(b.open, b.close))}
                        height={Math.max(1, Math.abs(y(b.close) - y(b.open)))}
                      />
                    </>
                  )}
                </g>
              );
            })}
            {!candles && (
              <>
                <path d={path + " L1000 210 L0 210 Z"} fill="url(#md-fill)" />
                <path
                  d={path}
                  fill="none"
                  stroke="#438aff"
                  strokeWidth="2.4"
                  vectorEffect="non-scaling-stroke"
                  strokeLinejoin="round"
                />
              </>
            )}
            <path
              d={`M0 ${y(bar.close)} H1000`}
              stroke="var(--cf-link)"
              strokeDasharray="4 5"
              opacity=".8"
            />
            {hover !== null && (
              <path
                d={`M${x(at)} 0 V250`}
                stroke="var(--muted)"
                strokeDasharray="5 5"
              />
            )}
          </svg>
          <span
            className="md-cursor"
            style={{ left: x(at) / 10 + "%", top: y(bar.close) / 2.5 + "%" }}
          />
          {[0, 1, 2, 3, 4].map((v) => (
            <span
              className="md-time"
              key={v}
              style={{
                left: v * 25 + "%",
                transform: `translateX(-${v * 25}%)`,
              }}
            >
              {date(bars[Math.round(((count - 1) * v) / 4)].time)}
            </span>
          ))}
        </div>
        <div className="md-axis">
          {[0, 1, 2, 3, 4].map(
            (v) =>
              Math.abs(y(bar.close) - 50 * v) > 15 && (
                <span key={v} style={{ top: v * 20 + "%" }}>
                  {price(top - (scale * v) / 4)}
                </span>
              ),
          )}
          <b style={{ top: y(bar.close) / 2.5 + "%" }}>{price(bar.close)}</b>
        </div>
      </div>
    </div>
  );
}

export function MarketChart() {
  const [symbol, select] = useState<Market>("BTC");
  const [range, setRange] = useState<RangeKey>("1D");
  const [candles, setCandles] = useState(true);
  const list = useQueries({ queries: symbols.map((s) => quote(s, "1D")) });
  const current = useQuery(quote(symbol, range));
  const bars = current.data?.bars;
  return (
    <>
      <section className="md-tape" aria-label="Select a market">
        {symbols.map((s, i) => {
          const data = list[i].data?.bars,
            move = data ? change(data) : 0;
          return (
            <button
              key={s}
              aria-label={labels[s] + " market"}
              title={labels[s] + " · 1 day change"}
              aria-description={
                data
                  ? "$" +
                    price(data[data.length - 1].close) +
                    " " +
                    pct(move) +
                    " over 1 day"
                  : undefined
              }
              aria-pressed={s === symbol}
              onClick={() => select(s)}
            >
              <span className={"asset-dot " + s} aria-hidden="true">
                {{ BTC: "₿", ETH: "♦", SOL: "≋", XRP: "Ⅹ" }[s]}
              </span>
              <span className="asset-title">
                {s}
                <small> / USD</small>
              </span>
              <strong>
                {data
                  ? "$" + price(data[data.length - 1].close)
                  : list[i].isError
                    ? "Unavailable"
                    : "…"}
              </strong>
              <span className={move >= 0 ? "md-up" : "md-down"}>
                {list[i].isError ? "Delayed" : data ? pct(move) : "—"}
              </span>
              {data && (
                <div className={move >= 0 ? "md-up" : "md-down"}>
                  <Spark bars={data} />
                </div>
              )}
            </button>
          );
        })}
      </section>
      <section className="md-card md-market" aria-label="Market chart">
        <div className="md-row">
          <h2>
            {labels[symbol]} <small>{symbol}/USD</small>
          </h2>
          <div className="md-controls">
            {(Object.keys(ranges) as RangeKey[]).map((r) => (
              <button
                key={r}
                aria-pressed={range === r}
                onClick={() => setRange(r)}
              >
                {r}
              </button>
            ))}
            <i />
            <button
              aria-pressed={!candles}
              aria-label="Line chart"
              onClick={() => setCandles(false)}
            >
              <ChartSpline size={17} />
            </button>
            <button
              aria-pressed={candles}
              aria-label="Candlestick chart"
              onClick={() => setCandles(true)}
            >
              <CandlestickChart size={17} />
            </button>
          </div>
        </div>
        {bars && current.data ? (
          <>
            <div className="md-price">
              ${price(bars[bars.length - 1].close)}{" "}
              <span className={change(bars) >= 0 ? "md-up" : "md-down"}>
                {pct(change(bars))} · {range}
              </span>
            </div>
            <Plot
              key={symbol + range}
              range={range}
              candles={candles}
              bars={bars}
              symbol={symbol}
            />
            <div className="md-source">
              <span>Kraken spot · {ranges[range][0]} min · USD</span>
              <span>
                {current.isError ? "Delayed · " : ""}
                {new Date(current.data.at).toLocaleTimeString()}
              </span>
            </div>
          </>
        ) : (
          <div className="md-missing" role="status">
            {current.isError ? (
              <button onClick={() => current.refetch()}>
                <RefreshCw size={16} /> Prices unavailable. Retry
              </button>
            ) : (
              "Loading market prices…"
            )}
          </div>
        )}
      </section>
    </>
  );
}
