import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Zap, Shield, TrendingUp, Activity, Check, AlertTriangle, Play } from "lucide-react";
import { api } from "../api/client";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CatiDeployment } from "@/components/AutoPilot/CatiDeployment";
import { decimalText, riskLevelFromAppetite } from "@/lib/deployment";
import { LiveTradingConfirmDialog } from "@/components/UI/LiveTradingConfirmDialog";
import { isPaperMode } from "@/utils/tradingMode";

export default function AutoPilot() {
    const navigate = useNavigate();
    // Onboarding hands over a suggested risk level / budget / account in the URL.
    // They only pre-fill the form: nothing is deployed until the user confirms.
    const [searchParams] = useSearchParams();
    const prefill = {
        riskLevel: searchParams.get("risk") ? riskLevelFromAppetite(searchParams.get("risk")) : undefined,
        budgetValue: decimalText(searchParams.get("budget") ?? "") ?? undefined,
        brokerAccountId: searchParams.get("account") ?? undefined,
    };
    const [loading, setLoading] = useState(false);
    const [brokers, setBrokers] = useState<import("@/api/client").BrokerAccount[]>([]);

    // Form State
    const [riskMode, setRiskMode] = useState<"conservative" | "balanced" | "aggressive">("balanced");
    const [allocationType, setAllocationType] = useState<"fixed_amount" | "percent_balance">("fixed_amount");
    const [totalCapitalBudget, setTotalCapitalBudget] = useState<number>(1000);
    const [allocationValue, setAllocationValue] = useState<number>(100);
    // Daily loss limit as % of day-opening account equity. Empty = inherit the
    // selected risk profile's default (resolved by the backend policy).
    const [dailyLossLimitPct, setDailyLossLimitPct] = useState<string>("");
    const [selectedBroker, setSelectedBroker] = useState<string>("");
    const [mode, setMode] = useState<"paper" | "live">("paper");
    // Validation / server errors are shown inline next to the deploy button.
    const [formError, setFormError] = useState<string | null>(null);
    // LIVE (real-money) deployments require an explicit confirmation.
    const [liveConfirmOpen, setLiveConfirmOpen] = useState(false);

    // Phase 7: Market & Forex
    const [marketType, setMarketType] = useState<"crypto" | "forex">("crypto");
    const [forexAllowlist, setForexAllowlist] = useState<string[]>([]);

    // Dynamic Forex Pairs from backend
    const [forexPairs, setForexPairs] = useState<string[]>([]);
    const [forexPairsLoading, setForexPairsLoading] = useState(false);
    const [forexPairsSource, setForexPairsSource] = useState<"broker" | "error" | null>(null);

    const [brokerState, setBrokerState] = useState<"loading" | "ready" | "error">("loading");
    const [attempt, retry] = useState(0);
    useEffect(() => {
        let current = true;
        api.getBrokerAccounts().then(data => {
            if (!current) return;
            if (!Array.isArray(data.accounts)) throw new Error("Missing account list");
            setBrokers(data.accounts);
            setBrokerState("ready");
        }).catch(() => { if (current) setBrokerState("error"); });
        return () => { current = false; };
    }, [attempt]);

    // Filter brokers by market and connected status
    const filteredBrokers = brokers.filter(b => {
        if (b.status !== "connected") return false; // Only allow fully connected accounts

        if (marketType === "crypto") return b.market_type === "crypto" || !b.market_type; // Default/Crypto
        if (marketType === "forex") return b.market_type === "forex";
        return true;
    });

    useEffect(() => {
        let cancelled = false;
        setForexAllowlist([]);
        setForexPairs([]);
        setForexPairsSource(null);
        setForexPairsLoading(false);
        const account=brokers.find(b=>b.id===selectedBroker && b.status==="connected" && b.market_type==="forex");
        if(marketType!=="forex"||!account?.broker_id||!account.environment)return;
        setForexPairsLoading(true);
        api.getForexInstruments(account.broker_id,account.id,account.environment).then(data=>{
            if(cancelled)return;
            if(data.source!=="broker"||!data.instruments.length)throw new Error();
            setForexPairs(data.instruments.map((inst:{symbol:string})=>inst.symbol));
            setForexPairsSource("broker");
        }).catch(()=>{
            if(!cancelled)setForexPairsSource("error");
        }).finally(()=>{if(!cancelled)setForexPairsLoading(false)});
        return ()=>{cancelled=true};
    },[brokers,selectedBroker,marketType]);

    useEffect(() => {
        // Auto-select first compatible broker if current selection is invalid
        const isCompatible = filteredBrokers.some(b=>b.id===selectedBroker);
        if (!isCompatible && filteredBrokers.length > 0) {
            setSelectedBroker(filteredBrokers.find(b=>b.environment?.toLowerCase()==="demo")?.id??filteredBrokers[0].id);
        } else if (!isCompatible) {
            setSelectedBroker("");
        }
    }, [marketType, brokers, filteredBrokers, selectedBroker]);

    const parseDailyLoss = (): number | null =>
        dailyLossLimitPct.trim() === "" ? null : parseFloat(dailyLossLimitPct);

    const validateForm = (): string | null => {
        if (!selectedBroker||!filteredBrokers.some(b=>b.id===selectedBroker)) return "Please select a broker account";
        if (!allocationValue || isNaN(allocationValue) || allocationValue <= 0) {
            return "Please enter a valid allocation amount";
        }
        if (!totalCapitalBudget || isNaN(totalCapitalBudget) || totalCapitalBudget <= 0) {
            return "Please enter a valid total capital budget";
        }
        if (allocationType === "fixed_amount" && allocationValue < 50) return "The minimum fixed amount is 50 USDT per position.";
        if (allocationType === "fixed_amount" && allocationValue > totalCapitalBudget) {
            return "Trade amount per position cannot exceed total capital budget";
        }
        if (allocationType === "percent_balance" && allocationValue > 100) {
            return "Position allocation percentage cannot exceed 100%";
        }
        const dailyLoss = parseDailyLoss();
        // Sent as a fraction (x / 100); the API accepts 0 < fraction < 1 and
        // bot-backend then applies the exact system limits and reports them.
        if (dailyLoss !== null && (isNaN(dailyLoss) || dailyLoss <= 0 || dailyLoss >= 100)) {
            return "Daily loss limit must be a percentage above 0 and below 100, or empty to use the risk profile default";
        }
        if (marketType === "forex" && (forexPairsLoading || forexPairsSource!=="broker" || !forexAllowlist.length || forexAllowlist.some(pair=>!forexPairs.includes(pair)))) {
            return "Please select at least one currency pair for Forex allowlist.";
        }
        return null;
    };

    const handleDeploy = async () => {
        const problem = validateForm();
        if (problem) {
            setFormError(problem);
            setLiveConfirmOpen(false);
            return;
        }
        const dailyLoss = parseDailyLoss();

        setFormError(null);
        setLoading(true);
        try {
            // Map frontend risk mode to backend expected format
            const riskModeMap: Record<string, "conservative" | "medium" | "aggressive"> = {
                "conservative": "conservative",
                "balanced": "medium",
                "aggressive": "aggressive"
            };

            await api.deployAutoPilot({
                broker_account_ids: [selectedBroker],
                risk_mode: riskModeMap[riskMode],
                allocation: {
                    total_capital_budget: totalCapitalBudget,
                    trade_amount_per_position: allocationValue,
                    allocation_type: allocationType
                },
                execution_mode: mode,
                symbol_universe_mode: "auto",
                market_type: marketType,
                forex_config: marketType === "forex" ? { allowlist: forexAllowlist } : undefined,
                // Backend stores a fraction of equity; null inherits the risk profile default.
                daily_loss_limit_pct: dailyLoss === null ? null : dailyLoss / 100
            });
            // Redirect to bots dashboard
            navigate("/dashboard/bots");
        } catch (e) {
            setFormError("Deployment failed: " + (e instanceof Error && e.message ? e.message : "unknown error"));
        } finally {
            setLoading(false);
        }
    };

    // Paper deploys immediately; LIVE opens the confirmation dialog first.
    const handleDeployClick = () => {
        const problem = validateForm();
        setFormError(problem);
        if (problem) return;
        if (!isPaperMode(mode)) {
            setLiveConfirmOpen(true);
            return;
        }
        handleDeploy();
    };

    const selectedBrokerAccount = brokers.find(b => b.id === selectedBroker);

    const riskCards = [
        {
            id: "conservative",
            title: "Conservative",
            icon: Shield,
            color: "text-link",
            bg: "bg-blue-400/10",
            border: "border-blue-400/20",
            activeBorder: "border-blue-400",
            desc: "Lowest-risk profile of the three: smaller exposure and tighter limits. Losses are still possible."
        },
        {
            id: "balanced",
            title: "Balanced",
            icon: Activity,
            color: "text-link",
            bg: "bg-primary/10",
            border: "border-primary/20",
            activeBorder: "border-primary",
            desc: "Middle profile: exposure and limits between Conservative and Aggressive."
        },
        {
            id: "aggressive",
            title: "Aggressive",
            icon: TrendingUp,
            color: "text-caution",
            bg: "bg-amber-400/10",
            border: "border-amber-400/20",
            activeBorder: "border-amber-400",
            desc: "Highest-risk profile: larger exposure and wider limits. Larger and faster losses are possible."
        }
    ];

    const togglePair = (pair: string) => {
        if (forexAllowlist.includes(pair)) {
            setForexAllowlist(forexAllowlist.filter(p => p !== pair));
        } else {
            setForexAllowlist([...forexAllowlist, pair]);
        }
    };

    return (
        <div className="pilot max-w-6xl mx-auto space-y-5 pb-8">
            {/* Header */}
            <div className="space-y-2">
                <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center shadow-lg shadow-primary/25">
                        <Zap className="text-white w-6 h-6" />
                    </div>
                    Auto Pilot
                </h1>
                <p className="text-muted-foreground max-w-2xl">
                    {marketType==="forex"?"Choose a connected forex account and review its eligible pairs, position limits and execution mode.":"Choose a connected exchange, a risk level and a budget. Review CATI’s position and loss limits before deploying to a demo account."}
                </p>
            </div>

            {/* 0. Market Selection */}
            <section className="bg-card border border-border rounded-2xl p-6 space-y-4">
                <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
                    Select market
                </h2>
                <div className="grid grid-cols-2 gap-4">
                    <button type="button" aria-pressed={marketType==="crypto"}
                        onClick={() => setMarketType("crypto")}
                        className={`cursor-pointer p-4 rounded-xl border transition-all text-center ${marketType === "crypto" ? "bg-blue-500/10 border-blue-500 text-foreground" : "bg-secondary border-border text-muted-foreground hover:border-border"}`}
                    >
                        <div className="font-bold">Crypto</div>
                        <div className="text-xs mt-1 ">CATI · eligible accounts</div>
                    </button>
                    <button type="button" aria-pressed={marketType==="forex"}
                        onClick={() => setMarketType("forex")}
                        className={`cursor-pointer p-4 rounded-xl border transition-all text-center ${marketType === "forex" ? "bg-blue-500/10 border-blue-500 text-foreground" : "bg-secondary border-border text-muted-foreground hover:border-border"}`}
                    >
                        <div className="font-bold">Forex</div>
                        <div className="text-xs mt-1 ">Broker instruments · legacy, not CATI</div>
                    </button>
                </div>
                {marketType === "forex" && (
                    <p role="note" className="text-xs text-caution">
                        Forex uses a separate broker workflow. Only instruments confirmed by your broker appear here. Currently, traditional markets are not available on the CATI path.
                    </p>
                )}
            </section>

            {formError&&marketType==="crypto"&&<p role="alert">{formError}</p>}
            {brokerState === "loading" ? <div role="status" className="cx-box">Loading exchange accounts…</div>
            : brokerState === "error" ? <div role="alert" className="cx-box">
                Could not load your exchange accounts.
                <button type="button" className="cx-action" onClick={() => {
                    setBrokerState("loading"); retry(value => value + 1);
                }}>Retry</button>
            </div> : marketType === "crypto" ? (
                /* Crypto deploys on the Step 1 contract: account, risk level, budget, backend preview. */
                <CatiDeployment accounts={filteredBrokers} initial={prefill} />
            ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Left Column: Configuration (legacy forex deployment) */}
                <div className="lg:col-span-2 space-y-8">

                    {/* 1. Broker Selection */}
                    <section className="bg-card border border-border rounded-2xl p-6 space-y-4">
                        <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
                            <span className="w-6 h-6 rounded-full bg-secondary flex items-center justify-center text-xs font-bold text-muted-foreground">2</span>
                            Select Account
                        </h2>

                        {filteredBrokers.length === 0 ? (
                            <div className="p-4 bg-yellow-500/10 border border-yellow-500/20 rounded-xl text-caution text-sm flex items-center gap-3">
                                <AlertTriangle className="w-5 h-5 flex-shrink-0" />
                                <div>
                                    No {marketType} broker accounts connected. Please connect an exchange account first.
                                    <br />
                                    <a href="/dashboard/brokers" className="underline font-bold mt-1 inline-block">Connect Broker</a>
                                </div>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                {filteredBrokers.map(broker => (
                                    <button type="button" aria-pressed={selectedBroker===broker.id}
                                        key={broker.id}
                                        onClick={() => setSelectedBroker(broker.id)}
                                        className={`cursor-pointer p-4 rounded-xl border transition-all ${selectedBroker === broker.id
                                            ? "bg-primary/10 border-primary shadow-lg shadow-primary/10"
                                            : "bg-secondary border-border hover:border-border"
                                            }`}
                                    >
                                        <div className="flex justify-between items-start">
                                            <div className="font-bold text-foreground">{broker.label || broker.broker_id}</div>
                                            {selectedBroker === broker.id && <Check className="w-4 h-4 text-link" />}
                                        </div>
                                        <div className="text-sm text-muted-foreground mt-1">{broker.broker_id}</div>
                                        {broker.environment && <div className="text-xs text-muted-foreground uppercase mt-2">{broker.environment}</div>}
                                    </button>
                                ))}
                            </div>
                        )}
                    </section>

                    {/* Forex Allowlist (Conditional) */}
                    {marketType === "forex" && (
                        <section className="bg-card border border-border rounded-2xl p-6 space-y-4">
                            <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
                                <span className="w-6 h-6 rounded-full bg-secondary flex items-center justify-center text-xs font-bold text-muted-foreground">3</span>
                                Trading Pairs (Allowlist)
                            </h2>
                            <p className="text-sm text-muted-foreground">Select the pairs you want the bot to trade. At least one required.</p>

                            {!selectedBroker?<p role="status">Connect a forex account to check instrument availability.</p>:!selectedBrokerAccount?.environment?<p role="alert">Account environment unavailable. Check your connection.</p>:forexPairsSource==="error"?<p role="alert">No verified broker instruments available.</p>:forexPairsLoading ? (
                                <div className="text-center py-8 text-muted-foreground">
                                    <div className="animate-spin h-8 w-8 border-2 border-primary border-t-transparent rounded-full mx-auto mb-2"></div>
                                    Loading available pairs...
                                </div>
                            ) : (
                                <>
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                        {forexPairs.map(pair => (
                                            <button type="button" aria-pressed={forexAllowlist.includes(pair)}
                                                key={pair}
                                                onClick={() => togglePair(pair)}
                                                className={`cursor-pointer px-3 py-2 rounded-lg border text-sm font-mono text-center transition-all ${forexAllowlist.includes(pair)
                                                    ? "bg-primary/20 border-primary text-link"
                                                    : "bg-secondary border-border text-muted-foreground hover:border-border"
                                                    }`}
                                            >
                                                {pair}
                                            </button>
                                        ))}
                                    </div>

                                    <div className="p-3 bg-blue-500/10 border border-blue-500/20 rounded-xl text-link text-xs flex gap-2">
                                        <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                                        <div>
                                            Forex markets are not 24/7. Missing market hours may result in skipped trades.
                                        </div>
                                    </div>
                                </>
                            )}
                        </section>
                    )}

                    {/* Risk Mode */}
                    <section className="bg-card border border-border rounded-2xl p-6 space-y-4">
                        <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
                            <span className="w-6 h-6 rounded-full bg-secondary flex items-center justify-center text-xs font-bold text-muted-foreground">{marketType === "forex" ? "4" : "3"}</span>
                            Risk Preference
                        </h2>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            {riskCards.map((card) => (
                                <motion.button type="button" aria-pressed={riskMode===card.id}
                                    key={card.id}
                                    whileHover={{ scale: 1.02 }}
                                    whileTap={{ scale: 0.98 }}
                                    onClick={() => setRiskMode(card.id as typeof riskMode)}
                                    className={`cursor-pointer relative overflow-hidden rounded-xl border p-4 transition-all ${riskMode === card.id ? `${card.bg} ${card.activeBorder}` : "bg-secondary border-border hover:border-border"
                                        }`}
                                >
                                    <div className={`mb-3 ${card.color}`}>
                                        <card.icon className="w-6 h-6" />
                                    </div>
                                    <h3 className="font-bold text-foreground mb-1">{card.title}</h3>
                                    <p className="text-xs text-muted-foreground">{card.desc}</p>
                                </motion.button>
                            ))}
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Risk profiles change position sizing and limits only. None of them guarantees a result or caps your loss.
                        </p>
                    </section>

                    {/* Allocation */}
                    <section className="bg-card border border-border rounded-2xl p-6 space-y-4">
                        <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
                            <span className="w-6 h-6 rounded-full bg-secondary flex items-center justify-center text-xs font-bold text-muted-foreground">{marketType === "forex" ? "5" : "4"}</span>
                            Capital Allocation
                        </h2>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            <div>
                                <label className="text-sm text-muted-foreground mb-2 block">Total Capital Budget (USDT)</label>
                                <input
                                    type="number"
                                    min="1" aria-label="Total capital budget in USDT"
                                    value={totalCapitalBudget}
                                    onChange={(e) => setTotalCapitalBudget(Number(e.target.value))}
                                    className="w-full bg-secondary border border-border rounded-lg px-4 py-2 text-foreground focus:border-primary focus:outline-none transition-colors font-mono"
                                />
                            </div>
                            <div className="flex-1">
                                <label className="text-sm text-muted-foreground mb-2 block">Allocation Type</label>
                                <div className="flex bg-secondary p-1 rounded-lg border border-border">
                                    <button
                                        onClick={() => setAllocationType("fixed_amount")}
                                        className={`flex-1 py-2 text-sm font-medium rounded-md transition-all ${allocationType === "fixed_amount" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-muted-foreground"
                                            }`}
                                    >
                                        Fixed Amount (USDT)
                                    </button>
                                    <button
                                        onClick={() => setAllocationType("percent_balance")}
                                        className={`flex-1 py-2 text-sm font-medium rounded-md transition-all ${allocationType === "percent_balance" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-muted-foreground"
                                            }`}
                                    >
                                        % of Balance
                                    </button>
                                </div>
                            </div>

                            <div className="flex-1">
                                <label className="text-sm text-muted-foreground mb-2 block">
                                    {allocationType === "fixed_amount" ? "Trade Amount per Position (USDT)" : "Position Allocation (%)"}
                                </label>
                                {allocationType === "fixed_amount" && (
                                    <p className="text-xs text-muted-foreground mb-2">
                                        Margin per trade: the position size is this amount × leverage. A trade whose loss at its stop would exceed your per-trade risk limit (at most 0.40% of account equity) is refused, never resized.
                                    </p>
                                )}
                                <div className="relative">
                                    <input
                                        type="number"
                                        aria-label={allocationType==="fixed_amount"?"Trade amount in USDT":"Position allocation percent"} value={allocationValue}
                                        onChange={(e) => {
                                            const val = parseFloat(e.target.value);
                                            if (!isNaN(val) && val > 0) {
                                                setAllocationValue(val);
                                            } else if (e.target.value === '') {
                                                setAllocationValue(0);
                                            }
                                        }}
                                        className="w-full bg-secondary border border-border rounded-lg px-4 py-2 text-foreground focus:border-primary focus:outline-none transition-colors font-mono"
                                    />
                                    <div className="absolute right-4 top-2 text-muted-foreground text-sm">
                                        {allocationType === "fixed_amount" ? "USDT" : "%"}
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div className="mt-4">
                            <label className="text-sm text-muted-foreground mb-2 block">
                                Daily Loss Limit (% of account equity)
                            </label>
                            <div className="relative">
                                <input
                                    type="number"
                                    min="0"
                                    step="0.1"
                                    aria-label="Daily loss limit percent" value={dailyLossLimitPct}
                                    placeholder="Use risk profile default"
                                    onChange={(e) => setDailyLossLimitPct(e.target.value)}
                                    className="w-full bg-secondary border border-border rounded-lg px-4 py-2 text-foreground focus:border-primary focus:outline-none transition-colors font-mono"
                                />
                                <div className="absolute right-4 top-2 text-muted-foreground text-sm">%</div>
                            </div>
                            <p className="text-xs text-muted-foreground mt-1">
                                {dailyLossLimitPct.trim() === ""
                                    ? "Inherited from the selected risk profile."
                                    : "Custom limit for this bot. New entries stop for the day once account losses reach it."}
                            </p>
                        </div>
                    </section>
                </div>

                {/* Right Column: Deploy Card */}
                <div className="lg:col-span-1">
                    <div className="sticky top-24 bg-card border border-border rounded-2xl p-6 space-y-6">
                        <h3 className="font-bold text-foreground text-lg">Deployment Summary</h3>

                        <div className="space-y-4">
                            <div className="flex justify-between items-center py-2 border-b border-border">
                                <span className="text-muted-foreground text-sm">Strategy</span>
                                <span className="text-foreground font-medium flex items-center gap-2">
                                    <Zap className="w-4 h-4 text-link" />
                                    Legacy forex
                                </span>
                            </div>

                            <div className="flex justify-between items-center py-2 border-b border-border">
                                <span className="text-muted-foreground text-sm">Market</span>
                                <span className="text-foreground font-medium uppercase">{marketType}</span>
                            </div>

                            <div className="flex justify-between items-center py-2 border-b border-border">
                                <span className="text-muted-foreground text-sm">Risk Mode</span>
                                <span className={`font-medium ${riskMode === 'conservative' ? 'text-link' :
                                    riskMode === 'balanced' ? 'text-link' : 'text-caution'
                                    } uppercase text-sm`}>{riskMode}</span>
                            </div>

                            <div className="flex justify-between items-center py-2 border-b border-border">
                                <span className="text-muted-foreground text-sm">Allocation</span>
                                <span className="text-foreground font-medium">
                                    {allocationType === 'fixed_amount' ? `${allocationValue} USDT` : `${allocationValue}%`}
                                </span>
                            </div>

                            <div className="flex justify-between items-center py-2 border-b border-border">
                                <span className="text-muted-foreground text-sm">Daily Loss Limit</span>
                                <span className="text-foreground font-medium">
                                    {dailyLossLimitPct.trim() === "" ? "Risk profile default" : `${dailyLossLimitPct}% (custom)`}
                                </span>
                            </div>

                            <div className="py-2">
                                <label className="text-sm text-muted-foreground mb-2 block">Execution Mode</label>
                                <div className="flex bg-secondary p-1 rounded-lg border border-border">
                                    <button
                                        onClick={() => setMode("paper")}
                                        className={`flex-1 py-1.5 text-xs font-bold uppercase rounded-md transition-all ${mode === "paper" ? "bg-blue-500/20 text-link shadow-sm" : "text-muted-foreground hover:text-muted-foreground"
                                            }`}
                                    >
                                        Paper
                                    </button>
                                    <button
                                        onClick={() => setMode("live")}
                                        className={`flex-1 py-1.5 text-xs font-bold uppercase rounded-md transition-all ${mode === "live" ? "bg-primary/20 text-link shadow-sm" : "text-muted-foreground hover:text-muted-foreground"
                                            }`}
                                    >
                                        Live
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div className="pt-4">
                            {formError && !liveConfirmOpen && (
                                <div role="alert" className="mb-3 p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-loss text-sm flex gap-2">
                                    <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                                    <span>{formError}</span>
                                </div>
                            )}
                            <button
                                onClick={handleDeployClick}
                                disabled={loading || !selectedBroker || forexPairsSource!=="broker" || !forexAllowlist.length}
                                className={`w-full py-4 rounded-xl font-bold text-lg flex items-center justify-center gap-2 transition-all shadow-lg hover:shadow-primary/25 disabled:opacity-50 disabled:cursor-not-allowed ${mode === 'live'
                                    ? "bg-gradient-to-r from-primary to-purple-600 text-white"
                                    : "bg-blue-500/10 text-link border border-blue-500/20 hover:bg-blue-500/20"
                                    }`}
                            >
                                {loading ? (
                                    <span className="w-6 h-6 border-2 border-border border-t-white rounded-full animate-spin" />
                                ) : (
                                    <>
                                        <Play className="w-5 h-5 fill-current" />
                                        {mode === 'live' ? "Deploy Live Bot" : "Start Paper Trading"}
                                    </>
                                )}
                            </button>
                            <p className="text-center text-xs text-muted-foreground mt-3">
                                {mode === 'live'
                                    ? "Real capital will be used and can be lost. You will be asked to confirm."
                                    : "Simulated trading with virtual funds. Results do not predict live performance."}
                            </p>
                        </div>
                    </div>
                </div>
            </div>
            )}

            <LiveTradingConfirmDialog
                isOpen={liveConfirmOpen}
                onClose={() => { if (!loading) setLiveConfirmOpen(false); }}
                onConfirm={handleDeploy}
                title="Deploy LIVE bot?"
                confirmLabel="Deploy live bot"
                demoTitle="Deploy bot on DEMO account?"
                demoConfirmLabel="Deploy on demo account"
                broker={selectedBrokerAccount?.broker_id || "unknown"}
                account={selectedBrokerAccount?.label || selectedBroker}
                environment={selectedBrokerAccount?.environment}
                details={[
                    { label: "Market", value: marketType.toUpperCase() },
                    { label: "Risk mode", value: riskMode.toUpperCase() },
                    { label: "Total capital budget", value: `${totalCapitalBudget} USDT` },
                    {
                        label: "Per position",
                        value: allocationType === "fixed_amount" ? `${allocationValue} USDT` : `${allocationValue}% of balance`
                    },
                    {
                        label: "Daily loss limit",
                        value: dailyLossLimitPct.trim() === "" ? "Risk profile default" : `${dailyLossLimitPct}% (custom)`
                    },
                ]}
                isLoading={loading}
                error={formError}
            />
        </div>
    );
}
