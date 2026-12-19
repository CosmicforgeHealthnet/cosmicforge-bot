export type Bar = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};
export const markets = {
  BTC: "XBTUSD",
  ETH: "ETHUSD",
  SOL: "SOLUSD",
  XRP: "XRPUSD",
};
export type Market = keyof typeof markets;
export const ranges = { "1D": [15, 96], "1W": [60, 168], "1M": [240, 180] };
export type RangeKey = keyof typeof ranges;

export function readBars(raw: unknown, range: RangeKey, now: number): Bar[] {
  if (!Array.isArray(raw)) throw Error("Missing prices");
  const [minutes, count] = ranges[range];
  const period = minutes * 60_000;
  const bars = raw.slice(-count).map((row): Bar => {
    if (!Array.isArray(row) || row.length < 7) throw Error("Incomplete price");
    const values = [row[0], row[1], row[2], row[3], row[4], row[6]];
    if (
      values.some(
        (value) =>
          (typeof value !== "string" && typeof value !== "number") ||
          !String(value).trim() ||
          !Number.isFinite(Number(value)),
      )
    )
      throw Error("Invalid price");
    const [seconds, open, high, low, close, volume] = values.map(Number);
    if (
      low <= 0 ||
      volume < 0 ||
      high < Math.max(open, close) ||
      low > Math.min(open, close)
    )
      throw Error("Inconsistent price");
    return { time: seconds * 1000, open, high, low, close, volume };
  });
  if (
    bars.length !== count ||
    bars.some((bar, i) => i > 0 && bar.time - bars[i - 1].time !== period)
  )
    throw Error("Incomplete history");
  const age = now - bars[bars.length - 1].time;
  if (age < -60_000 || age > period + 120_000)
    throw Error("Delayed market data");
  return bars;
}
