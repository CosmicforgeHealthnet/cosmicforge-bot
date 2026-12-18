// Route keys are locale-independent. Add a translated catalog and regional
// availability review before publishing another locale or hreflang variant.
export const pages: Record<string, [string, string]> = {
  "/": [
    "Crypto futures trading bot and demo tools",
    "Explore the CF TradeX crypto futures bot. Compare paper trading with a Binance Futures demo, estimate trading costs and review how risk checks work.",
  ],
  "/features": [
    "Trading bots and portfolio analytics",
    "Explore CATI trading signals, bot deployment, exchange connectivity, execution monitoring and portfolio analytics.",
  ],
  "/how-it-works": [
    "How automated trading works",
    "Follow six steps from account verification and broker setup to risk controls, bot supervision and performance analysis.",
  ],
  "/markets": [
    "Supported markets and brokers",
    "Check which exchanges, instruments and demo environments support automated trading and where execution is unavailable.",
  ],
  "/brokers/binance": [
    "Binance Futures demo bot setup and checks",
    "Learn how to connect Binance Futures demo credentials, check permissions and monitor USDT perpetual orders.",
  ],
  "/technology": [
    "Algorithmic trading technology",
    "Follow the CATI decision process from market data and strategy evaluation through risk checks, execution and feedback.",
  ],
  "/risk-management": [
    "Automated risk management",
    "Understand position budgets, daily loss limits, trading exposure, bot supervision and account security.",
  ],
  "/track-record": [
    "Trading performance and methodology",
    "Review published performance, maximum drawdown and reporting methods separately for live trading, demos and backtests.",
  ],
  "/pricing": [
    "Trading bot plans and pricing",
    "Learn how to compare bot limits, exchange connections and subscription periods, and separate platform charges from exchange fees.",
  ],
  "/resources": [
    "Trading automation resources",
    "Find practical trading guides, integration documentation, release information and support for CF TradeX.",
  ],
  "/guides/paper-trading": [
    "Paper trading vs. exchange demo for crypto bots",
    "See how paper trading differs from an exchange demo. Follow a sample order from signal to fill and record what the simulation leaves out.",
  ],
  "/guides/backtesting": [
    "How to audit a crypto trading bot backtest",
    "Check for look-ahead bias, test a strategy on unseen dates and compare gross and net results with a worked example and a downloadable worksheet.",
  ],
  "/tools/futures-fee-calculator": [
    "Crypto futures fee and slippage calculator",
    "Estimate round-trip trading costs in USDT. Change entry and exit fees, slippage and the number of trades to see how much a bot simulation leaves out.",
  ],
  "/faq": [
    "Trading automation FAQ",
    "Answers about account setup, exchange keys, demo trading, security, bot operation, subscriptions and support.",
  ],
  "/about": [
    "About the platform and support",
    "Learn how CF TradeX connects traders to their own exchange accounts and how to get help with the platform.",
  ],
  "/status": [
    "Platform status",
    "Check current service availability and incident updates published by the CF TradeX operations team.",
  ],
  "/risk-disclosure": [
    "Trading risk disclosure",
    "Read about leverage, loss of capital, execution risk, technical interruptions and simulated performance.",
  ],
  "/terms": [
    "Terms of service",
    "Review the current publication and approval status of the CF TradeX terms of service.",
  ],
  "/privacy": [
    "Privacy policy",
    "Review the CF TradeX privacy document and publication status.",
  ],
};
export const origin = new URL(
  import.meta.env.VITE_SITE_URL || "https://cftradex.com",
).origin;
export const legal = ["/terms", "/privacy", "/risk-disclosure"];
export const faq = [
  [
    "How does CF TradeX work?",
    "CF TradeX is automated trading software. It evaluates market signals, applies your configured limits and sends eligible orders to your connected exchange account. You remain responsible for monitoring it.",
  ],
  [
    "Which brokers can I connect?",
    "Binance Futures demo is the documented integration for USDT perpetual contracts. Always check account eligibility and local restrictions. Other brokers are not advertised as available.",
  ],
  [
    "What do I need to get started?",
    "Register with an email address, complete verification and review the account requirements shown during onboarding. You can explore the platform before connecting an exchange.",
  ],
  [
    "Does every trading signal become an order?",
    "No. Strategy rules, risk checks and account permissions can prevent execution. Review the signal history and bot activity together to understand a decision.",
  ],
  [
    "Can I limit my risk?",
    "Set a capital budget, position amount and daily loss limit. Reaching the daily limit blocks new entries. Open positions can still lose value.",
  ],
  [
    "How is demo trading different from live trading?",
    "A demo account uses virtual funds. Live orders put real capital at risk. Fills, fees and liquidity may differ significantly. A subscription alone does not activate live trading.",
  ],
  [
    "What permissions should my API key have?",
    "Create a dedicated key for the correct environment. Grant only the required reading and trading permissions, disable withdrawals and never send a secret to support.",
  ],
  [
    "How do I manage my subscription?",
    "Compare the current plans on Pricing. Once signed in, open Subscription to review your plan and available billing actions.",
  ],
  [
    "How do I protect my account?",
    "Use a unique password and enable authenticator-based two-factor authentication in Security. Review active sessions and revoke unfamiliar access.",
  ],
  [
    "Where can I get support?",
    "Sign in and open Support to submit a ticket. Include the time and affected feature. Leave out passwords, API keys and verification codes. Check Platform status for ongoing incidents.",
  ],
];
export const markets = [
  [
    "Cryptocurrency",
    "USDT perpetual contracts on Binance Futures demo. Check the instrument list in your connected account.",
  ],
  [
    "Futures",
    "Crypto perpetuals only. Traditional futures contracts are unavailable.",
  ],
  ["Forex", "Forex trading automation is unavailable."],
  ["Commodities", "Commodity contracts are unavailable."],
  ["Indices", "Index trading is unavailable."],
  ["Equities", "Stocks and equity derivatives are unavailable."],
];
export const steps = [
  [
    "Create your account",
    "Verify your email and check the security settings before adding an exchange.",
    "Email verified",
    "Two-factor authentication",
  ],
  [
    "Connect a broker",
    "Select Binance Futures demo and verify the API key belongs to that environment.",
    "Binance Futures",
    "Demo account",
  ],
  [
    "Set your limits",
    "Choose a risk profile and review capital, position and daily loss limits.",
    "Balanced profile",
    "Daily limit set",
  ],
  [
    "Review and deploy",
    "Confirm the exchange, mode and allocated capital in the deployment preview before starting the bot.",
    "CATI strategy",
    "Demo deployment",
  ],
  [
    "Supervise operations",
    "Compare signals with orders, review warnings and pause the bot when you need to investigate.",
    "Order history",
    "Bot running",
  ],
  [
    "Analyze performance",
    "Review portfolio exposure and drawdowns alongside realized results and fees.",
    "Portfolio analytics",
    "Drawdown history",
  ],
];
