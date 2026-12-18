import test from "node:test";
import assert from "node:assert/strict";
import { roundTrip } from "../site/costs.ts";
const base = { size: 1000, entry: 0.04, exit: 0.04, slip: 2, count: 20 };
test("illustrative round trips include fees and adverse slippage twice", () => {
  const r = roundTrip(base)!;
  assert.equal(r.fees, 0.8);
  assert.equal(r.slippage, 0.4);
  assert.ok(Math.abs(r.total - 24) < 1e-10);
});
test("asymmetric fees and zero slippage", () => {
  assert.equal(
    roundTrip({ ...base, entry: 0, exit: 0.05, slip: 0 })?.total,
    10,
  );
  assert.equal(roundTrip({ ...base, entry: 0, exit: 0, slip: 0 })?.total, 0);
});
test("reject incomplete, negative, nonfinite or fractional counts", () => {
  for (const bad of [
    { count: 1.5 },
    { count: 0 },
    { entry: NaN },
    { exit: -1 },
    { slip: Infinity },
    { slip: 10001 },
    { size: 0 },
    { size: 1e10 },
  ])
    assert.equal(roundTrip({ ...base, ...bad }), null);
});
