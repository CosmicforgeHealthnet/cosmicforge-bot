import { CostCalculator } from "./CostCalculator";
import { accountUrl } from "@/site/destinations";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  ShieldCheck,
  LockKeyhole,
  Fingerprint,
  Database,
  BrainCircuit,
  Workflow,
  Send,
  Landmark,
  Activity,
  Plus,
} from "lucide-react";
import { faq, markets, pages } from "./catalog";

const stages = [
  [Database, "Market data", "Observe price and volume from the exchange."],
  [
    BrainCircuit,
    "CATI intelligence",
    "Interpret market conditions and identify candidate signals.",
  ],
  [
    Workflow,
    "Strategy rules",
    "Evaluate entry and exit conditions for each candidate.",
  ],
  [
    ShieldCheck,
    "Risk checks",
    "Check exposure, loss limits and execution permissions.",
  ],
  [Send, "Execution", "Submit eligible orders in the selected environment."],
  [Landmark, "Exchange", "Receive order updates and reconcile fills."],
  [Activity, "Monitoring", "Review activity, exposure and performance."],
] as const;
export function Pipeline() {
  return (
    <ol className="pipeline">
      {stages.map(([Icon, name, text], i) => (
        <li key={name}>
          <Icon />
          <small>0{i + 1}</small>
          <h3>{name}</h3>
          <p>{text}</p>
        </li>
      ))}
    </ol>
  );
}
export function Risk() {
  return (
    <div className="tiles">
      <article>
        <ShieldCheck />
        <h3>Exposure limits</h3>
        <p>
          Choose Conservative, Balanced or Aggressive and set the amount per
          position. A daily loss limit can block new entries. It cannot
          guarantee a maximum loss.
        </p>
      </article>
      <article>
        <LockKeyhole />
        <h3>Protected credentials</h3>
        <p>
          Broker credentials are encrypted at rest. Use a separate API key with
          withdrawals disabled. Revoke compromised keys at the exchange
          immediately.
        </p>
      </article>
      <article>
        <Fingerprint />
        <h3>Account supervision</h3>
        <p>
          Enable two-factor authentication and check your sessions. Pause or
          stop a bot when necessary, then verify open orders and positions
          directly at the exchange.
        </p>
      </article>
    </div>
  );
}
export function Questions() {
  return (
    <div className="questions">
      {faq.map(([q, a]) => (
        <details key={q}>
          <summary>
            {q}
            <Plus size={19} />
          </summary>
          <p>{a}</p>
        </details>
      ))}
    </div>
  );
}
export function Markets() {
  return (
    <>
      <Link className="exchange" to="/brokers/binance">
        <Landmark />
        <b>Binance Futures</b>
        <span>Demo integration</span>
        <ArrowUpRight />
      </Link>
      <div className="marketList">
        {markets.map(([name, detail], i) => (
          <div key={name}>
            <b>{name}</b>
            <small>{i < 2 ? "Crypto demo" : "Unavailable"}</small>
            <p>{detail}</p>
          </div>
        ))}
      </div>
      <p className="note">
        Availability varies by jurisdiction and account. Additional brokers and
        traditional markets are potential expansion areas with no announced
        launch date.
      </p>
    </>
  );
}
const articles: Record<string, string[][]> = {
  "/brokers/binance": [
    [
      "Check eligibility",
      "Confirm that Binance Futures demo is available in your region. Use the exchange’s demo environment for USDT perpetuals. A spot or live key is not interchangeable with a demo key.",
    ],
    [
      "Create a separate key",
      "Generate dedicated demo API credentials at the exchange. Restrict permissions to the balance, position and trading access required for the bot. Leave withdrawals disabled.",
    ],
    [
      "Verify the connection",
      "In Brokers, select the demo environment and enter the key only in the connection form. Verify the account label, supported instruments and mode in the deployment preview.",
    ],
    [
      "If orders stop",
      "Pause the bot and compare order history with the exchange. Check key permissions and expiry. Deleting a connection does not close positions or revoke keys.",
    ],
  ],
  "/guides/paper-trading": [
    [
      "Historical simulation",
      "A backtest replays historical data against a strategy. Review the date range, fees and maximum drawdown. A strategy fitted to one period may fail in another.",
    ],
    [
      "Paper trading",
      "Paper trading models orders with virtual balances. Compare each signal with the simulated order and check how much of the budget it would use.",
    ],
    [
      "Exchange demo",
      "A demo sends orders to a test environment at the exchange. Practice pausing the bot and reconciling its positions. Test liquidity and fills can differ from real markets.",
    ],
    [
      "Live exposure",
      "Live orders use real funds and can incur losses, funding charges and liquidation. Verify permissions, effective leverage and open orders independently. Never infer live access or expected returns from demo results.",
    ],
  ],
  "/guides/backtesting": [
    [
      "Start with a rule you can reproduce",
      "A backtest replays decisions against historical prices. Write down the instrument, candle interval, time zone, signal rule, order type and exit rule before reviewing the result. A chart alone cannot show whether two runs used the same inputs.",
    ],
    [
      "Could the order have happened at that price?",
      "Imagine a bot that waits for a one-minute candle to finish above its opening price. It can only know that condition after the candle closes. A report that buys at the opening price of that same candle uses information from the future. Compare the signal timestamp with the first price the simulation allowed it to use.",
    ],
    [
      "Keep a period the strategy has never seen",
      "For a six-month example, develop the rule on months one through four, choose settings using month five and reserve month six for a single evaluation. Save the settings before opening that final report. If you change them after seeing the result, label the period as part of development and reserve new data for another test.",
    ],
    [
      "Work through the costs",
      "Suppose a fictional test earns 18 USDT before costs on 20 completed round trips. Each side trades 1,000 USDT. At an assumed 0.04% fee per side, the fees total 16 USDT. Two basis points of adverse slippage on each side add 8 USDT. That leaves a loss of 6 USDT before funding. Use your own inputs and avoid charging the same costs twice.",
    ],
    [
      "Look at the worst stretch",
      "If simulated equity rises to 1,250 USDT and then falls to 1,000 USDT, the drop from the peak is 250 divided by 1,250, or 20%. Scan every peak and subsequent trough to find the largest drawdown. Record whether the report includes open positions, since a closed-trades-only curve can hide losses between exits.",
    ],
    [
      "Record what would change your conclusion",
      "Repeat the run with a slower fill assumption or a different period, changing one input at a time. Record rejected orders, gaps in price data and missing funding charges next to the result. A historical simulation gives no assurance of future performance. The figures here are arithmetic examples, with no CF TradeX returns implied.",
    ],
  ],
  "/about": [
    [
      "Our product",
      "CF TradeX provides software for configuring and supervising automated trading on your own exchange account. You choose the account, mode and risk parameters. The exchange handles execution and holds your funds.",
    ],
    [
      "Customer support",
      "For an account issue, sign in and open Support. Describe the affected screen and time of the incident. Never include API secrets or authentication codes.",
    ],
    [
      "Publication policy",
      "We distinguish simulated activity from live trading. The track record explains which groups meet publication thresholds. Check the legal pages for document versions and review status.",
    ],
  ],
};
const worksheet =
  "data:text/csv;charset=utf-8," +
  encodeURIComponent(
    [
      "Run label,Instrument,Interval,Rule version,Start UTC,End UTC,Assumed fill timing,Round trips,Gross USDT,Fees USDT,Slippage USDT,Funding paid less received USDT,Net USDT,Peak to trough drawdown %,Missing observations,Notes",
      ...[
        "Development",
        "Validation",
        "Unseen test",
        "Slippage sensitivity",
      ].map((label) => label + ",".repeat(15)),
    ].join("\r\n"),
  );
const titles: Record<string, string> = {
  "/markets": "Markets and brokers",
  "/faq": "Frequently asked questions",
  "/technology": "Inside CATI",
  "/resources": "Resource library",
  "/risk-management": "Control trading exposure",
};
export function Information({ path }: { path: string }) {
  const [title, description] = pages[path];
  return (
    <section className="wrap blockSection">
      {path.startsWith("/guides/") || path.startsWith("/tools/") ? (
        <nav className="guide-nav" aria-label="Breadcrumb">
          <Link to="/">CF TradeX</Link> / <Link to="/resources">Resources</Link>
        </nav>
      ) : (
        <div className="kicker">CF TradeX</div>
      )}
      <h1>{titles[path] || title}</h1>
      <p>{description}</p>
      {path === "/tools/futures-fee-calculator" && <CostCalculator />}
      {path === "/technology" && (
        <>
          <h2 className="sr-only">Trade evaluation stages</h2>
          <Pipeline />
          <div className="reading">
            <h2>When a signal stops</h2>
            <p>
              A candidate signal needs to satisfy the strategy and the
              configured risk limits. For example, hitting the daily loss limit
              can prevent an entry even when market conditions match. Check the
              bot’s activity and the exchange’s order history before
              intervening.
            </p>
            <h2>What automation can decide</h2>
            <p>
              CATI evaluates trading conditions within the selected profile. You
              choose the account and capital allocation. Automated decisions can
              be wrong, especially during sudden price movements or data
              interruptions.
            </p>
            <h2>How to evaluate an automation platform</h2>
            <p>
              When comparing AI-powered trading automation, ask which decisions
              a model can make and which rules remain fixed. In CF TradeX, start
              with the deployment preview. Confirm the account, mode and limits,
              then compare signals with actual orders. A model label alone tells
              you nothing about expected performance.
            </p>
            <Link to="/track-record">Review the reporting methodology →</Link>
          </div>
        </>
      )}
      {path === "/risk-management" && (
        <>
          <h2 className="sr-only">Risk controls</h2>
          <Risk />
          <div className="reading">
            <h2>Demo and real money</h2>
            <p>
              Practice with virtual funds first. In live markets, a sudden move
              or interrupted connection can cause execution at a worse price
              than expected. Leverage increases both exposure and liquidation
              risk.
            </p>
            <Link to="/risk-disclosure">
              Read the trading risk disclosure →
            </Link>
          </div>
        </>
      )}
      {path === "/markets" && (
        <>
          <Markets />
          <div className="reading">
            <h2>What does a broker connection enable?</h2>
            <p>
              Multi-broker trading bots depend on separate permissions for each
              venue. A connection may support reading balances without
              permission to trade. Check the exchange, instrument and execution
              mode in your deployment preview before starting a bot.
            </p>
            <p>
              On a USDT perpetual, profit and loss are settled in USDT. The
              contract has no fixed expiry. Funding payments and leverage can
              change your exposure even if you leave the bot settings unchanged.
            </p>
            <Link to="/guides/paper-trading">
              Compare paper, demo and live trading →
            </Link>
          </div>
        </>
      )}
      {path === "/faq" && <Questions />}
      {path === "/resources" && (
        <>
          <h2 className="sr-only">Guides and platform references</h2>
          <div className="tiles">
            {[
              "/guides/paper-trading",
              "/guides/backtesting",
              "/tools/futures-fee-calculator",
              "/brokers/binance",
              "/technology",
              "/faq",
              "/track-record",
              "/status",
            ].map((url) => (
              <Link key={url} to={url}>
                <ArrowUpRight />
                <h3>{pages[url][0]}</h3>
                <p>{pages[url][1]}</p>
              </Link>
            ))}
          </div>
        </>
      )}
      {articles[path] && (
        <div className="reading">
          {articles[path].map(([heading, text]) => (
            <section key={heading}>
              <h2>{heading}</h2>
              <p>{text}</p>
            </section>
          ))}
          {path === "/guides/paper-trading" && (
            <>
              <h2>Follow one simulated order</h2>
              <p>
                Imagine a signal at 10:00 UTC for two virtual units. A paper
                simulator might mark both filled immediately. An exchange demo
                could acknowledge the order, fill one unit and leave the other
                open. If the bot records two filled units, its position is now
                different from the demo account. Compare the submitted size,
                cumulative filled size and remaining order before running
                another test.
              </p>
              <h2>What to log during a demo</h2>
              <p>
                Record the environment, UTC time, instrument, expected action,
                observed status and reason for any rejection. Keep credentials
                and account identifiers out of the log. When you pause the bot,
                check the demo account separately for resting orders and
                positions. A pause alone does not establish that the account is
                flat.
              </p>
              <p>
                <Link to="/brokers/binance">
                  Review the Binance Futures demo checklist
                </Link>{" "}
                or{" "}
                <Link to="/guides/backtesting">
                  check a historical simulation
                </Link>
                .
              </p>
            </>
          )}
          {path === "/brokers/binance" && (
            <>
              <h2>Why did the demo accept a connection but send no order?</h2>
              <p>
                A successful balance check only demonstrates read access. First
                match the selected environment to the demo account. Then compare
                the symbol and time in the activity feed with the exchange order
                history. If a risk check rejected the signal before submission,
                there may be no exchange order to find.
              </p>
              <p>
                For a submitted order with an uncertain response, reconcile its
                status before trying again. A timeout alone cannot tell you
                whether the exchange accepted it. Do not switch to a live key to
                troubleshoot a demo.
              </p>
              <p>
                <Link to="/guides/paper-trading">
                  See how to reconcile a partial fill
                </Link>
                .
              </p>
            </>
          )}
          {path === "/guides/backtesting" && (
            <>
              <p>
                <a download="CF-TradeX-backtest-review.csv" href={worksheet}>
                  Download the blank backtest review worksheet (CSV)
                </a>
              </p>
              <p>
                Further reading:{" "}
                <a href="https://www.nfa.futures.org/rulebooksql/rules.aspx?RuleID=9025&amp;Section=9">
                  NFA discussion of hypothetical results
                </a>
                .
              </p>
              <p>
                <Link to="/tools/futures-fee-calculator">
                  Recalculate the execution costs
                </Link>{" "}
                ·{" "}
                <Link to="/track-record">Read the performance methodology</Link>
              </p>
            </>
          )}
          <Link
            to={path === "/about" ? accountUrl("/dashboard/support") : "/risk-management"}
          >
            {path === "/about" ? "Open support" : "Review risk controls"} →
          </Link>
        </div>
      )}
    </section>
  );
}
