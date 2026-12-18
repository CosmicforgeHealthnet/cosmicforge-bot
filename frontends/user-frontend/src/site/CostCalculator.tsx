import { useState } from "react";
import { Link } from "react-router-dom";
import { roundTrip } from "./costs";
import "./costs.css";

const inputs = [
  ["size", "Trade value per side (USDT)", "1000", 0, 1e9],
  ["entry", "Entry fee (%)", "0.04", 0, 100],
  ["exit", "Exit fee (%)", "0.04", 0, 100],
  ["slip", "Slippage per side (basis points)", "2", 0, 10000],
  ["count", "Completed round trips", "20", 1, 100000],
] as const;
const initial = Object.fromEntries(
  inputs.map(([key, , value]) => [key, value]),
);
const display = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 6,
});
function money(v: number) {
  return v > 0 && v < 0.000001
    ? "< 0.000001 USDT"
    : display.format(v) + " USDT";
}
export function CostCalculator() {
  const [values, set] = useState<Record<string, string>>(initial);
  const value = (key: string) =>
    values[key].trim() === "" ? NaN : Number(values[key]);
  const result = roundTrip({
    size: value("size"),
    entry: value("entry"),
    exit: value("exit"),
    slip: value("slip"),
    count: value("count"),
  });
  return (
    <>
      <p className="note">
        Illustrative inputs only. Enter your own assumptions. Calculations stay
        in your browser.
      </p>
      <div className="fee-grid">
        <fieldset>
          <legend>Simulation inputs</legend>
          {inputs.map(([key, label, , min, max]) => (
            <label key={key}>
              {label}
              <input
                type="number"
                inputMode={key === "count" ? "numeric" : "decimal"}
                step={key === "count" ? 1 : "any"}
                required
                min={min}
                max={max}
                value={values[key]}
                onChange={(e) => set({ ...values, [key]: e.target.value })}
              />
            </label>
          ))}
          <button
            type="button"
            className="inlineLink"
            onClick={() => set(initial)}
          >
            Reset example
          </button>
        </fieldset>
        <div className="fee-result" role="status" aria-atomic="true">
          {result ? (
            <>
              <span>Estimated cost across all round trips</span>
              <strong>{money(result.total)}</strong>
              <h2>One round trip</h2>
              <dl>
                {(
                  [
                    ["Entry and exit fees", result.fees],
                    ["Slippage on both sides", result.slippage],
                    ["Combined cost", result.single],
                  ] as const
                ).map(([label, n]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{money(n)}</dd>
                  </div>
                ))}
              </dl>
            </>
          ) : (
            <p>
              Complete every field. Use a trade value above zero up to 1
              billion, fees from 0 to 100%, slippage from 0 to 10,000 basis
              points and 1 to 100,000 whole round trips.
            </p>
          )}
        </div>
      </div>
      <div className="reading">
        <h2>What does a 1,000 USDT round trip cost?</h2>
        <p>
          Suppose a simulated bot opens and closes a position with 1,000 USDT of
          trade value on each side. At an illustrative fee of 0.04% each way,
          the two fees add up to 0.80 USDT. Two basis points of adverse slippage
          on each side add another 0.40 USDT. That comes to 1.20 USDT per round
          trip, or 24 USDT for 20 identical round trips.
        </p>
        <p>
          If a simulated report shows 18 USDT of profit before those costs,
          subtracting 24 USDT changes the result to a loss of 6 USDT. Check
          whether the report already deducted fees or used actual fill prices
          before subtracting anything.
        </p>
        <h2>How to reproduce the estimate</h2>
        <p>
          Multiply trade value by the sum of both fee percentages divided by
          100. Add trade value times twice the slippage input divided by 10,000.
          Multiply that sum by the number of completed round trips. One basis
          point equals 0.01%.
        </p>
        <p>
          Use the value of the contracts traded. A margin deposit alone does not
          tell you how large the trade was. The model assumes equal entry and
          exit values, nonnegative fees and the same adverse slippage on both
          fills. It excludes funding, rebates, liquidation charges and any
          separate subscription. It cannot predict execution prices or returns.
        </p>
        <h2>Where to find the inputs</h2>
        <p>
          Use the fee schedule for the specific contract and order type. For
          example, an order that adds liquidity can have a different rate from
          one that immediately takes it. Compare each simulated fill to the
          reference price recorded when the bot sent the order. If you have no
          fill data, label the input as an assumption.
        </p>
        <p>
          Reference:{" "}
          <a href="https://www.binance.com/en/support/faq/detail/98488a516eb84e3eb34605683dffd554">
            Binance Futures fee categories
          </a>
          . The example rates above are fictional.
        </p>
        <p>
          <Link to="/guides/backtesting">
            Audit a backtest with these costs
          </Link>{" "}
          ·{" "}
          <Link to="/guides/paper-trading">Compare paper and demo trading</Link>
        </p>
      </div>
    </>
  );
}
