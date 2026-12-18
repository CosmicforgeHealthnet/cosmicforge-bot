import { useMutation } from "@tanstack/react-query";
import { api } from "@/api/client";

const limits = {
  portfolio_risk_pct: "Portfolio risk",
  per_trade_risk_pct: "Risk per trade",
  max_margin_usage_pct: "Maximum margin usage",
  max_drawdown_pct: "Maximum drawdown",
  daily_loss_limit_pct: "Daily loss limit",
};
const size = {
  account_balance: "Balance (USDT)",
  risk_percentage: "Risk per trade (%)",
  entry_price: "Entry price (USDT)",
  stop_loss_price: "Stop price (USDT)",
};
export function RiskCheck() {
  return (
    <section className="cx-box space-y-3">
      <h2 className="font-semibold text-lg">Risk planning</h2>
      <p className="text-sm text-muted-foreground">
        These checks use the risk profile service. They never save parameters,
        place orders or authorize deployment. Check the enforced limits in your
        bot preview.
      </p>
      <Calculator sizing={false} />
      <Calculator sizing />
    </section>
  );
}
function Calculator({ sizing }: { sizing: boolean }) {
  const check = useMutation({
    mutationFn: async (data: FormData) => {
      const n = (key: string) => Number(data.get(key));
      if (sizing) {
        if (n("entry_price") === n("stop_loss_price"))
          return ["Choose a stop price different from entry."];
        const result = await api.calculatePositionSize({
          account_balance: n("account_balance"),
          risk_percentage: n("risk_percentage") / 100,
          entry_price: n("entry_price"),
          stop_loss_price: n("stop_loss_price"),
        });
        if (
          ![
            result.quantity,
            result.risk_amount_usdt,
            result.leverage_implied,
            result.stop_distance,
          ].every((v) => Number.isFinite(v) && v > 0)
        )
          throw Error();
        return [
          "Quantity · " + result.quantity,
          "Risk · " + result.risk_amount_usdt + " USDT",
          "Stop distance · " + result.stop_distance + " USDT",
          "Implied leverage · " + result.leverage_implied + "×",
        ];
      }
      const result = await api.validateRiskParams(
        Object.fromEntries(
          Object.keys(limits).map((key) => [key, n(key) / 100]),
        ),
      );
      if (
        typeof result.valid !== "boolean" ||
        !Array.isArray(result.errors) ||
        !Array.isArray(result.warnings)
      )
        throw Error();
      return [
        result.valid && !result.errors.length
          ? "Within profile ranges"
          : "Outside profile ranges",
        ...result.errors,
        ...result.warnings,
      ];
    },
  });
  return (
    <details>
      <summary className="cursor-pointer text-link">
        {sizing ? "Position size estimate" : "Check risk percentages"}
      </summary>
      <form
        onChange={() => check.reset()}
        onSubmit={(e) => {
          e.preventDefault();
          check.mutate(new FormData(e.currentTarget));
        }}
        className="space-y-3 py-4"
      >
        <fieldset
          disabled={check.isPending}
          className="grid gap-3 sm:grid-cols-2"
        >
          {Object.entries(sizing ? size : limits).map(([field, label]) => (
            <label key={field} className="text-sm">
              {label}
              {!sizing && " (%)"}
              <input
                name={field}
                type="number"
                step="any"
                min="0.00000001"
                max={!sizing || field === "risk_percentage" ? 100 : undefined}
                inputMode="decimal"
                required
                className="mt-1 block w-full rounded-lg border border-border bg-secondary p-2"
              />
            </label>
          ))}
        </fieldset>
        <button className="cx-action" disabled={check.isPending}>
          {check.isPending
            ? "Checking…"
            : sizing
              ? "Estimate size"
              : "Check limits"}
        </button>
        {check.isError && (
          <p role="alert">
            The risk service couldn’t confirm this request. No result is
            available. You can retry or contact support.
          </p>
        )}
        <div role="status">
          {check.data?.map((message, i) => (
            <p key={i}>{message}</p>
          ))}
        </div>
      </form>
    </details>
  );
}
