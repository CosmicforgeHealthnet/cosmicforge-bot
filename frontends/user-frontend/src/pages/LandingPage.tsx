import { accountUrl } from "@/site/destinations";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronDown, Activity } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/public";
import { useMarketing } from "@/context/MarketingContext";
import { Wave } from "@/site/Wave";
import { Terminal } from "@/site/Terminal";
import { Risk, Pipeline, Markets, Questions } from "@/site/Information";
import { Tools } from "./Features";
import { Plans } from "./Pricing";
import { Journey } from "./HowItWorks";
export default function LandingPage() {
  const { trackEvent } = useMarketing();
  const { data } = useQuery({
    queryKey: ["public_home"],
    queryFn: api.getPublicHome,
  });
  const subtitle = data?.["home.hero"]?.subtitle;
  return (
    <>
      <section className="hero">
        <Wave />
        <div className="intro">
          <div className="tag">
            <Activity size={16} />
            CF TradeX
          </div>
          <h1>
            Crypto futures bots.
            <br />
            <em>Demo first.</em>
          </h1>
          <p>
            {typeof subtitle === "string" && subtitle.trim()
              ? subtitle
              : "Explore a Binance Futures demo, follow each signal through its risk checks and compare simulated orders with the fills you receive."}
          </p>
          <div className="actions">
            <Link
              className="cta"
              to={accountUrl("/register")}
              onClick={() =>
                trackEvent("cta_click", "/", { label: "hero_primary" })
              }
            >
              Get Started <ArrowRight size={18} />
            </Link>
            <a className="cta secondary" href="#platform">
              Explore the Platform <ChevronDown size={17} />
            </a>
          </div>
        </div>
        <Terminal />
      </section>
      <section className="wrap blockSection">
        <div className="kicker">Product</div>
        <h2>One view of your trading operations</h2>
        <Tools />
        <Link className="inlineLink" to="/features">
          Explore the command center →
        </Link>
      </section>
      <section className="band">
        <div className="wrap blockSection">
          <div className="kicker">Technology</div>
          <h2>How CATI evaluates a trade</h2>
          <Pipeline />
          <Link className="inlineLink" to="/technology">
            Inside the decision process →
          </Link>
        </div>
      </section>
      <section className="wrap blockSection">
        <div className="kicker">Markets and brokers</div>
        <h2>Where you can trade</h2>
        <Markets />
      </section>
      <section className="wrap blockSection">
        <div className="kicker">How it works</div>
        <h2>From setup to supervision</h2>
        <Journey />
      </section>
      <section className="band">
        <div className="wrap blockSection">
          <div className="kicker">Risk management</div>
          <h2>Set boundaries before deployment</h2>
          <Risk />
          <Link className="inlineLink" to="/risk-management">
            Review safeguards →
          </Link>
        </div>
      </section>
      <section className="wrap blockSection">
        <div className="kicker">Track record</div>
        <h2>Read results in context</h2>
        <p>
          Compare published returns, maximum drawdown and reporting periods
          where available. Live results, demo activity and historical
          simulations are reported separately. Past performance cannot predict
          future results.
        </p>
        <p>
          <Link className="inlineLink" to="/guides/backtesting">
            How to check a bot backtest
          </Link>
        </p>
        <Link className="inlineLink" to="/track-record">
          View performance and methodology →
        </Link>
      </section>
      <section className="wrap blockSection">
        <div className="kicker">Pricing</div>
        <h2>Plans and account limits</h2>
        <Plans />
        <Link className="inlineLink" to="/tools/futures-fee-calculator">
          Estimate futures fees and slippage →
        </Link>
      </section>
      <section className="wrap blockSection">
        <div className="kicker">FAQ</div>
        <h2>Frequently asked questions</h2>
        <Questions />
      </section>
    </>
  );
}
