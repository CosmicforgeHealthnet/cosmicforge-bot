export type Scenario = {
  size: number;
  entry: number;
  exit: number;
  slip: number;
  count: number;
};

// Linear, quote-settled example. Both sides use the same reference notional.
export function roundTrip(s: Scenario) {
  const { size, entry, exit, slip, count } = s;
  if (
    ![size, entry, exit, slip, count].every(Number.isFinite) ||
    size <= 0 ||
    size > 1e9 ||
    entry < 0 ||
    exit < 0 ||
    slip < 0 ||
    entry > 100 ||
    exit > 100 ||
    slip > 10000 ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 100000
  )
    return null;
  const fees = (size * (entry + exit)) / 100;
  const slippage = (size * 2 * slip) / 10000;
  const single = fees + slippage;
  return { fees, slippage, single, total: single * count };
}
