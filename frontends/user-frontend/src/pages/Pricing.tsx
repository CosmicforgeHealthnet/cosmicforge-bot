import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { Check } from "lucide-react";
import { api } from "@/api/public";
import { useMarketing } from "@/context/MarketingContext";
import { SignedIn } from "@/site/viewer";
import { useContext } from "react";
import { accountUrl, website } from "@/site/destinations";

export function Plans() {
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["public_pricing"],
    queryFn: api.getPublicPricing,
  });
  const { trackEvent, createPricingIntent } = useMarketing();
  const isAuthenticated = useContext(SignedIn);
  const navigate = useNavigate();
  const [selected, choose] = useState("month");
  const plans = data?.plans ?? [];
  const periods = [
    ...new Set(plans.filter((p) => p.price > 0).map((p) => p.interval)),
  ];
  const period = periods.includes(selected) ? selected : periods[0];
  if (isLoading) return <p role="status">Loading current plans…</p>;
  if (!plans.length)
    return (
      <p role="status">
        Plans are currently unavailable.{" "}
        <button className="inlineLink" onClick={() => refetch()}>
          Retry
        </button>
      </p>
    );
  return (
    <>
      {periods.length > 1 && (
        <div className="choices">
          {periods.map((p) => (
            <button
              key={p}
              aria-pressed={p === period}
              onClick={() => choose(p)}
            >
              {p === "year" ? "Annual" : p === "month" ? "Monthly" : p}
            </button>
          ))}
        </div>
      )}
      <div className="tiles">
        {plans
          .filter((p) => !p.price || p.interval === period)
          .map((plan) => {
            const e = plan.entitlements;
            const specs = [
              ["Bot profiles", e.max_bots],
              ["Exchange accounts", e.max_accounts],
              ["Backtesting", e.backtesting],
              [
                "Live trading entitlement",
                e.live_trading === "true" ? "Included" : "Excluded",
              ],
              [
                "Advanced reports",
                e.advanced_reports === "true" ? "Included" : "Excluded",
              ],
            ];
            return (
              <article className="plan" key={plan.id}>
                <h3>{plan.name}</h3>
                <strong>
                  {new Intl.NumberFormat("en-US", {
                    style: "currency",
                    currency: plan.currency,
                    minimumFractionDigits: 0,
                  }).format(plan.price)}
                </strong>{" "}
                {plan.currency}
                {plan.price > 0 ? " / " + plan.interval : ""}
                {specs.map(([label, value]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <b>{value}</b>
                  </div>
                ))}
                <button
                  className="cta"
                  onClick={() => {
                    trackEvent("pricing_plan_select", "/pricing", {
                      plan_id: plan.id,
                    });
                    if (isAuthenticated)
                      return navigate(
                        "/dashboard/subscription?plan=" +
                          encodeURIComponent(plan.id),
                      );
                    void createPricingIntent(plan.id);
                    const target = accountUrl(
                      "/register?plan=" + encodeURIComponent(plan.id),
                    );
                    if (website) window.location.assign(target);
                    else navigate(target);
                  }}
                >
                  <Check size={17} />
                  {isAuthenticated
                    ? "Manage subscription"
                    : "Choose " + plan.name}
                </button>
              </article>
            );
          })}
      </div>
      <p className="note">
        Entitlements define plan limits. Exchange eligibility, verification and
        execution controls still apply. Confirm billing in Subscription after
        sign-in.
      </p>
    </>
  );
}
export default function Pricing() {
  return (
    <section className="wrap blockSection">
      <div className="kicker">Pricing</div>
      <h1>Choose your trading plan</h1>
      <p>
        Compare bot profiles, exchange connections and reporting access. Review
        the billing interval before subscribing.
      </p>
      <Plans />
      <div className="reading">
        <h2>What does a bot cost to run?</h2>
        <p>
          A platform subscription covers access to software. Exchange fees
          depend on each fill. Funding on a perpetual contract can be a cost or
          a credit. Compare these separately so that a monthly plan price never
          stands in for the full cost of trading.
        </p>
        <p>
          For example, 20 simulated round trips at 1.20 USDT each would add 24
          USDT in execution costs before funding or subscription charges.{" "}
          <Link to="/tools/futures-fee-calculator">
            Change the example in the fee calculator
          </Link>
          .
        </p>
        <h2>Which limits matter?</h2>
        <p>
          Count the bot profiles you want to configure and the exchange accounts
          you need to connect. Check both limits independently. If you only need
          to practice, review demo access before paying for a higher limit.
        </p>
        <h2>What happens when I choose a plan?</h2>
        <p>
          New customers continue to registration. Choosing a plan here does not
          charge your account. After sign-in, open Subscription to review the
          available billing options and confirm any paid change.
        </p>
      </div>
    </section>
  );
}
