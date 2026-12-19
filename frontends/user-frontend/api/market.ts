// Display-only spot prices. Never forward cookies, user headers or broker credentials.
const pairs = new Map([
  ["BTC", "XBTUSD"],
  ["ETH", "ETHUSD"],
  ["SOL", "SOLUSD"],
  ["XRP", "XRPUSD"],
]);
const intervals = new Map([
  ["1D", 15],
  ["1W", 60],
  ["1M", 240],
]);
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const pair = pairs.get(params.get("symbol") || "");
  const interval = intervals.get(params.get("range") || "");
  if (!pair || !interval || params.size !== 2)
    return new Response(null, { status: 400 });
  try {
    const response = await fetch(
      `https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=${interval}`,
      {
        signal: AbortSignal.timeout(7000),
        redirect: "error",
        credentials: "omit",
      },
    );
    if (!response.ok) throw Error();
    const data = await response.json();
    const rows = Object.values(data.result ?? {}).find(Array.isArray);
    if (data.error?.length || !Array.isArray(rows) || !rows.length)
      throw Error();
    return Response.json(
      { rows: rows.slice(-180), observedAt: Date.now() },
      {
        headers: {
          "Cache-Control":
            "public, max-age=10, s-maxage=45, stale-while-revalidate=30",
        },
      },
    );
  } catch {
    return new Response(null, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
