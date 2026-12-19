import test from "node:test";
import assert from "node:assert/strict";
import { readBars, ranges, type RangeKey } from "../lib/marketBars.ts";
import { GET } from "../../api/market.ts";
const now = 1780000000000;
function fixture(range: RangeKey) {
  const [mins, count] = ranges[range];
  return Array.from({ length: count }, (_, i) => [
    now / 1000 - (count - 1 - i) * 60 * mins,
    "11",
    "13",
    "9",
    "12",
    "11",
    "56",
    3,
  ]);
}

test("Candle data maps OHLC and base volume for each chart period", () => {
  for (const range of Object.keys(ranges) as RangeKey[]) {
    const bars = readBars(fixture(range), range, now);
    assert.equal(bars.length, ranges[range][1]);
    assert.deepEqual(bars[bars.length - 1], {
      time: now,
      open: 11,
      high: 13,
      low: 9,
      close: 12,
      volume: 56,
    });
  }
});
test("Reject stale, malformed, missing and unordered price history", () => {
  for (const bad of [[], [{}], fixture("1D").slice(1), fixture("1D").reverse()])
    assert.throws(() => readBars(bad, "1D", now));
  assert.throws(() => readBars(fixture("1D"), "1D", now + 60 * 60 * 1000));
  for (const [index, value] of [
    [4, 15],
    [3, 12],
    [2, 9],
    [6, -1],
    [4, NaN],
    [0, 0],
  ] as const) {
    const bars = fixture("1D");
    bars[2][index] = value;
    assert.throws(() => readBars(bars, "1D", now));
  }
});
test("Market handler only requests a supported public pair and never forwards authentication", async (t) => {
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      assert.equal(
        url,
        "https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=15",
      );
      assert.equal(options.credentials, "omit");
      assert.equal(options.headers, undefined);
      return Response.json({
        error: [],
        result: { XXBTZUSD: fixture("1D"), last: 0 },
      });
    },
  );
  const base = "https://example.test/api/market?";
  for (const q of [
    "symbol=BAD&range=1D",
    "symbol=BTC&range=3D",
    "symbol=BTC&range=1D&x=y",
    "symbol=BTC&symbol=ETH&range=1D",
  ]) {
    assert.equal((await GET(new Request(base + q))).status, 400);
  }
  assert.equal(mock.mock.callCount(), 0);
  const good = await GET(
    new Request(base + "symbol=BTC&range=1D", {
      headers: { cookie: "fixture", authorization: "fixture" },
    }),
  );
  assert.equal(good.status, 200);
  assert.deepEqual((await good.json()).rows, fixture("1D"));
  assert.equal(mock.mock.callCount(), 1);
  mock.mock.mockImplementation(async () =>
    Response.json({ error: ["upstream failed"] }),
  );
  assert.equal(
    (await GET(new Request(base + "symbol=BTC&range=1D"))).status,
    503,
  );
});
