/**
 * Step 1.9 -- deploy a CATI bot on the shared deployment contract.
 *
 * The user chooses an exchange account, a risk level and a budget. Everything
 * else on this screen (environment, what the level means in money, the typical
 * position, the minimum budget, whether deployment is possible and why not) is
 * the backend's preview of exactly what it will enforce. There is no leverage
 * control and no paper / live switch: the environment is the connected
 * account's own, and the engine sets leverage inside the level's ceiling.
 */
import { useEffectEvent, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, Check, Info, Loader2, Lock, Play, RefreshCw, Shield, TrendingUp } from "lucide-react";
import { api } from "@/api/client";
import {
    DeploymentRefusedError, decimalText, ageLabel, buildDeploymentRequest, formFingerprint, formatPct, formatUsdt, isStale, newRequestId,
    previewRiskIsConsistent, typicalPositionView, validateForm,
} from "@/lib/deployment";
import type { Blocker, BudgetType, DeploymentForm, DeploymentPreview, RiskLevel } from "@/lib/deployment";
import { effectiveMarketScope, marketScopeLabel, marketScopeOptions } from "@/lib/markets";

interface BrokerAccount {
    id: string;
    broker_id: string;
    label?: string;
    name?: string;
    environment?: string;
    status?: string;
}

interface Props {
    accounts: BrokerAccount[];
    /** Pre-filled values (onboarding). Nothing is deployed until the user confirms here. */
    initial?: { riskLevel?: RiskLevel; budgetValue?: string; brokerAccountId?: string };
}

const LEVELS: { id: RiskLevel; title: string; icon: typeof Shield; tone: string; active: string; text: string }[] = [
    { id: "conservative", title: "Conservative", icon: Shield, tone: "text-link", active: "bg-blue-400/10 border-blue-400",
        text: "Lower risk · tighter limits" },
    { id: "balanced", title: "Balanced", icon: Activity, tone: "text-link", active: "bg-primary/10 border-primary",
        text: "Moderate risk · balanced limits" },
    { id: "aggressive", title: "Aggressive", icon: TrendingUp, tone: "text-caution", active: "bg-amber-400/10 border-amber-400",
        text: "Higher risk · wider limits" },
];

const PREVIEW_DEBOUNCE_MS = 450;

function Row({ label, value, hint }: { label: string; value: string; hint?: string }) {
    return (
        <div className="flex justify-between items-start gap-4 py-2 border-b border-border">
            <span className="text-muted-foreground text-sm">{label}{hint && <span className="block text-xs text-muted-foreground">{hint}</span>}</span>
            <span className="text-foreground font-medium text-sm text-right tabular-nums shrink-0">{value}</span>
        </div>
    );
}

function BlockerList({ blockers }: { blockers: Blocker[] }) {
    if (blockers.length === 0) return null;
    return (
        <ul role="alert" className="space-y-2">
            {blockers.map((b, i) => (
                <li key={`${b.code}-${i}`} className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-sm text-loss flex gap-2">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <div>
                        <div>{b.message || b.code}</div>
                        {b.action && <div className="text-loss text-xs mt-1">{b.action}</div>}
                        {typeof b.minimum_deployable_budget === "string" && (
                            <div className="text-loss text-xs mt-1">Minimum budget for this level: {formatUsdt(b.minimum_deployable_budget)}</div>
                        )}
                        <details className="mt-1 text-xs"><summary className="cursor-pointer">Technical details</summary><code>{b.code}</code></details>
                    </div>
                </li>
            ))}
        </ul>
    );
}

export function CatiDeployment({ accounts, initial }: Props) {
    const navigate = useNavigate();
    const [form, setForm] = useState<DeploymentForm>({
        brokerAccountId: initial?.brokerAccountId ?? "",
        riskLevel: initial?.riskLevel ?? "balanced",
        budgetType: initial?.budgetValue ? "fixed_amount" : "percent_balance",
        budgetValue: initial?.budgetValue ?? "100",
        maxPositionUsdt: "",
        dailyLossLimitPct: "",
        riskAcknowledged: false,
        marketScope: "CRYPTO_ONLY",
    });
    // Step 7.3: what the backend says about each market. Traditional markets are shown, never enabled.
    const availability = useQuery({ queryKey: ["marketAvailability"], queryFn: api.getMarketAvailability, retry: false,
        staleTime: 60_000 });
    const scopeOptions = marketScopeOptions(availability.data ?? null);
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [preview, setPreview] = useState<DeploymentPreview | null>(null);
    const [previewFor, setPreviewFor] = useState<string | null>(null);
    const [previewLoading, setPreviewLoading] = useState(false);
    const [previewError, setPreviewError] = useState<string | null>(null);
    const [deploying, setDeploying] = useState(false);
    const [deployError, setDeployError] = useState<string | null>(null);
    const [deployBlockers, setDeployBlockers] = useState<Blocker[]>([]);
    const [refreshTick, setRefreshTick] = useState(0);
    const [now, setNow] = useState(() => Date.now());

    const fingerprint = formFingerprint(form);
    // One request id per deploy intent: it changes when the intent changes and
    // is reused on every retry, so a retry can never create a second bot.
    const intent = useRef<{ fingerprint: string; requestId: string }>({ fingerprint, requestId: newRequestId() });
    if (intent.current.fingerprint !== fingerprint) intent.current = { fingerprint, requestId: newRequestId() };

    const set = <K extends keyof DeploymentForm>(key: K, value: DeploymentForm[K]) => {
        setDeployError(null);
        setDeployBlockers([]);
        setForm((f) => ({ ...f, [key]: value }));
    };

    // Select the only / first account once accounts are known.
    useEffect(() => {
        if (accounts.length === 0) return;
        if (!accounts.some((a) => a.id === form.brokerAccountId)) setForm((f) => ({ ...f, brokerAccountId: accounts.find(a=>["demo","paper","testnet","practice"].includes(a.environment?.toLowerCase()??""))?.id??accounts[0].id }));
    }, [accounts, form.brokerAccountId]);

    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 15_000);
        return () => window.clearInterval(timer);
    }, []);

    const formProblem = validateForm(form) ?? (form.maxPositionUsdt.trim() === "" ? "Enter the maximum amount per position." : null);

    const previewInput = useEffectEvent(() => buildDeploymentRequest({...form,riskAcknowledged:false},intent.current.requestId));
    // Debounced preview of exactly what the backend will enforce.
    useEffect(() => {
        if (formProblem) {
            setPreview(null);
            setPreviewFor(null);
            setPreviewError(null);
            setPreviewLoading(false);
            return;
        }
        const controller = new AbortController();
        setForm(f=>f.riskAcknowledged?{...f,riskAcknowledged:false}:f);
        setPreviewLoading(true);
        const timer = window.setTimeout(async () => {
            try {
                const input = previewInput();
                const result = await api.previewDeployment(input, controller.signal);
                if(controller.signal.aborted) return;
                if(result.schema_version!==input.schema_version || result.request_id!==intent.current.requestId || result.broker_account_id!==input.broker_account_id)
                    throw new Error("Account or request mismatch. Refresh to try again.");
                if(result.can_deploy && !previewRiskIsConsistent(result, input.risk_level))
                    throw Error("Risk limits are missing or inconsistent. Refresh the preview.");
                setPreview(result);
                setPreviewFor(fingerprint);
                setPreviewError(null);
            } catch (error) {
                if (controller.signal.aborted) return;
                if (error instanceof DeploymentRefusedError && error.preview) {
                    setPreview({...error.preview,can_deploy:false});
                    setPreviewFor(fingerprint);
                    setPreviewError(null);
                } else {
                    setPreview(null);
                    setPreviewFor(null);
                    setPreviewError(error instanceof Error && error.message ? error.message : "The preview could not be loaded.");
                }
            } finally {
                if (!controller.signal.aborted) setPreviewLoading(false);
            }
        }, PREVIEW_DEBOUNCE_MS);
        return () => {
            controller.abort();
            window.clearTimeout(timer);
        };
        // The acknowledgement is not part of the previewed intent.
    }, [fingerprint, formProblem, refreshTick]);

    const previewCurrent = preview !== null && previewFor === fingerprint;
    const blockers = useMemo(() => {
        const fromPreview = previewCurrent ? preview.blockers : [];
        const seen = new Set(fromPreview.map((b) => b.code));
        return [...fromPreview, ...deployBlockers.filter((b) => !seen.has(b.code))];
    }, [previewCurrent, preview, deployBlockers]);
    const balanceStale = previewCurrent && preview.can_deploy && isStale(preview.account?.observed_at, now);
    const canDeploy = !formProblem && previewCurrent && preview.can_deploy === true && preview.money && preview.environment==="DEMO" && preview.consent?.text
        && accounts.some(a=>a.id===preview.broker_account_id) && blockers.length === 0 && form.riskAcknowledged
        && !previewLoading && !deploying && !balanceStale;

    const handleDeploy = async () => {
        if (!canDeploy) return;
        if(isStale(preview.account?.observed_at,Date.now())){
            setNow(Date.now());
            return;
        }
        setDeploying(true);
        setDeployError(null);
        setDeployBlockers([]);
        try {
            const result = await api.deployBot(buildDeploymentRequest(form, intent.current.requestId));
            navigate(`/dashboard/bots/${result.bot.id}`);
        } catch (error) {
            if (error instanceof DeploymentRefusedError) {
                setForm(f=>({...f,riskAcknowledged:false}));
                setDeployBlockers(error.blockers);
                if (error.preview) {
                    setPreview({...error.preview,can_deploy:false});
                    setPreviewFor(fingerprint);
                }
                if (error.blockers.length === 0) setDeployError(error.message);
            } else {
                // The outcome is unknown (timeout / network): the same request id is
                // kept, so pressing Deploy again returns the same bot if it was created.
                setDeployError(`${error instanceof Error && error.message ? error.message : "The deployment request did not complete."} `
                    + "It is safe to press Deploy again: the same request can only ever create one bot.");
            }
        } finally {
            setDeploying(false);
        }
    };

    const money = previewCurrent ? preview.money : undefined;
    const selected = accounts.find((a) => a.id === form.brokerAccountId);
    const environment = previewCurrent ? preview.environment : undefined;

    if (accounts.length === 0) {
        return (
            <div className="p-4 bg-yellow-500/10 border border-yellow-500/20 rounded-xl text-caution text-sm flex items-center gap-3">
                <AlertTriangle className="w-5 h-5 flex-shrink-0" />
                <div>
                    No connected exchange account. Connect a supported demo account first.
                    <br />
                    <a href="/dashboard/brokers" className="underline font-bold mt-1 inline-block">Connect an exchange account</a>
                </div>
            </div>
        );
    }

    return (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start">
            <div className="min-w-0 space-y-4">
                {/* Account */}
                <section className="bg-card border border-border rounded-xl p-4 space-y-3">
                    <h2 className="text-lg font-semibold text-foreground">Exchange account</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {accounts.map((account) => (
                            <button
                                type="button"
                                key={account.id}
                                onClick={() => set("brokerAccountId", account.id)}
                                aria-pressed={form.brokerAccountId === account.id}
                                className={`text-left p-4 rounded-xl border transition-all ${form.brokerAccountId === account.id
                                    ? "bg-primary/10 border-primary" : "bg-secondary border-border hover:border-border"}`}
                            >
                                <div className="flex justify-between items-start">
                                    <div className="font-bold text-foreground">{account.label || account.name || account.broker_id}</div>
                                    {form.brokerAccountId === account.id && <Check className="w-4 h-4 text-link" />}
                                </div>
                                <div className="text-sm text-muted-foreground mt-1 uppercase">{account.broker_id}</div>
                                {account.environment && <div className="text-xs text-muted-foreground uppercase mt-2">{account.environment}</div>}
                            </button>
                        ))}
                    </div>
                    <p className="text-xs text-muted-foreground">One bot per connected account.</p>
                </section>

                {/* Risk level */}
                <section className="bg-card border border-border rounded-xl p-4 space-y-3">
                    <h2 className="text-lg font-semibold text-foreground">Risk level</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {LEVELS.map((level) => (
                            <button
                                type="button"
                                key={level.id}
                                onClick={() => set("riskLevel", level.id)}
                                aria-pressed={form.riskLevel === level.id}
                                className={`text-left rounded-lg border p-3 transition-all min-h-0 ${form.riskLevel === level.id
                                    ? level.active : "bg-secondary border-border hover:border-border"}`}
                            >
                                <div className="flex items-center gap-2 mb-1"><level.icon className={`w-5 h-5 ${level.tone}`} /><div className="font-semibold text-foreground">{level.title}</div>{form.riskLevel===level.id && <Check className="w-4 h-4 text-link ml-auto shrink-0" />}</div>
                                <p className="text-xs text-muted-foreground">{level.text}</p>
                            </button>
                        ))}
                    </div>
                    <p className="text-xs text-muted-foreground">
                        All risk levels can lose money. The engine sizes and manages trades automatically.
                    </p>
                </section>

                {/* Position limit is separate from the capital used to calculate risk. */}
                <section className="bg-card border border-border rounded-xl p-4 space-y-3">
                    <h2 className="text-lg font-semibold text-foreground">Budget per position</h2>
                    <label htmlFor="deploy-max-position" className="text-sm font-medium block">Maximum amount per position</label>
                    <div className="relative">
                        <input id="deploy-max-position" aria-describedby="position-help" aria-invalid={!!form.maxPositionUsdt.trim() && !decimalText(form.maxPositionUsdt)} inputMode="decimal" value={form.maxPositionUsdt} placeholder="e.g. 80" onChange={(e) => set("maxPositionUsdt", e.target.value)} className="w-full bg-secondary border border-border rounded-lg px-4 py-2 pr-16 text-foreground focus:border-primary focus:outline-none tabular-nums" />
                        <span className="absolute right-4 top-2 text-sm text-muted-foreground">USDT</span>
                    </div>
                    <p id="position-help" className="text-sm text-muted-foreground">This caps each position in USDT. The bot may open smaller positions.</p>
                    {formProblem && form.maxPositionUsdt.trim() && <p role="alert" className="text-sm text-loss">{formProblem}</p>}
                    {!formProblem && <a className="pilot-jump" href="#deployment-summary">
                        {previewLoading ? "Checking limits…" : previewError || blockers.length || balanceStale ? "Review deployment issues" : "Review deployment summary"} ↓
                    </a>}
                    <button type="button" onClick={() => setShowAdvanced((v) => !v)} className="text-sm text-link hover:underline" aria-expanded={showAdvanced}>{showAdvanced ? "Hide advanced settings" : "Advanced settings"}</button>
                    {showAdvanced && (
                        <div className="space-y-3 pt-2 border-t border-border">
                    <h3 className="text-sm font-medium">Risk capital</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                            <span className="text-sm text-muted-foreground mb-2 block">Capital basis</span>
                            <div className="flex bg-secondary p-1 rounded-lg border border-border">
                                {([["fixed_amount", "Fixed amount"], ["percent_balance", "% of balance"]] as [BudgetType, string][]).map(([id, label]) => (
                                    <button type="button" key={id} onClick={() => setForm(f=>({...f,budgetType:id,budgetValue:id==="percent_balance"?"100":""}))} aria-pressed={form.budgetType === id} className={`flex-1 py-2 text-sm font-medium rounded-md transition-all ${form.budgetType === id ? "bg-card text-foreground" : "text-muted-foreground"}`}>{label}</button>
                                ))}
                            </div>
                        </div>
                        <div>
                            <label htmlFor="deploy-budget" className="text-sm text-muted-foreground mb-2 block">{form.budgetType === "fixed_amount" ? "Risk capital (USDT)" : "Risk capital (% of equity)"}</label>
                            <div className="relative">
                                <input id="deploy-budget" inputMode="decimal" value={form.budgetValue} onChange={(e) => set("budgetValue", e.target.value)} className="w-full bg-secondary border border-border rounded-lg px-4 py-2 pr-16 text-foreground focus:border-primary focus:outline-none tabular-nums" />
                                <span className="absolute right-4 top-2 text-sm text-muted-foreground">{form.budgetType === "fixed_amount" ? "USDT" : "%"}</span>
                            </div>
                        </div>
                    </div>
                    <p className="text-xs text-muted-foreground">Default: account equity. Adjust only if you want to use a smaller capital base for the risk calculations.</p>

                            <div>
                            <label htmlFor="deploy-daily-loss" className="text-sm text-muted-foreground mb-2 block">Daily loss pause (% of risk capital)</label>
                            <input id="deploy-daily-loss" inputMode="decimal" value={form.dailyLossLimitPct} placeholder="Use the risk level's value" onChange={(e) => set("dailyLossLimitPct", e.target.value)} className="w-full bg-secondary border border-border rounded-lg px-4 py-2 text-foreground focus:border-primary focus:outline-none tabular-nums" />
                            <p className="text-xs text-muted-foreground mt-1">Can only tighten the risk level's daily pause.</p>
                            </div>
                        </div>
                    )}
                </section>

                {/* Markets (Step 7.3) */}
                <section className="bg-card border border-border rounded-xl p-4 space-y-3" aria-labelledby="deploy-markets-heading">
                    <h2 id="deploy-markets-heading" className="text-lg font-semibold text-foreground">Markets</h2>
                    <div className="grid grid-cols-1 gap-2">
                        {scopeOptions.map((option) => {
                            const active = effectiveMarketScope(form.marketScope, availability.data ?? null) === option.scope;
                            return (
                                <button
                                    type="button"
                                    key={option.scope}
                                    disabled={!option.selectable}
                                    aria-pressed={active}
                                    aria-disabled={!option.selectable}
                                    onClick={() => option.selectable && set("marketScope", option.scope)}
                                    className={`text-left rounded-lg border p-3 transition-all ${active
                                        ? "bg-primary/10 border-primary" : "bg-secondary border-border"} ${option.selectable ? "hover:border-border" : "opacity-60 cursor-not-allowed"}`}
                                >
                                    <div className="flex justify-between items-start">
                                        <div className="font-bold text-foreground">{option.title}</div>
                                        {active && <Check className="w-4 h-4 text-link" />}
                                        {!option.selectable && <Lock className="w-4 h-4 text-muted-foreground" aria-label="Not available" />}
                                    </div>
                                    <p className="text-xs text-muted-foreground mt-1">{option.description}</p>
                                    {!option.selectable && (
                                        <div className="mt-1 text-xs font-medium text-caution">Not available</div>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                    <div className="text-xs text-muted-foreground">
                        <details><summary className="cursor-pointer">Market availability details</summary>
                            <ul className="mt-2 space-y-1">
                                {scopeOptions.filter(option => !option.selectable).flatMap(option => option.reasons).map((reason, index) => (
                                    <li key={index}>{reason}</li>
                                ))}
                            </ul>
                        </details>
                    </div>
                </section>
            </div>

            {/* What this means */}
            <div className="min-w-0 pilot-summary" id="deployment-summary" tabIndex={-1}>
                <div className="bg-card border border-border rounded-xl p-4 space-y-4">
                    <div className="flex items-center justify-between">
                        <h3 className="font-bold text-foreground text-lg">Deployment summary</h3>
                        <button
                            type="button"
                            onClick={() => setRefreshTick((t) => t + 1)}
                            disabled={previewLoading || !!formProblem}
                            className="inline-flex items-center gap-2 text-sm text-link disabled:opacity-50"
                            aria-label="Refresh preview"
                        >
                            {previewLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} Refresh
                        </button>
                    </div>

                    {formProblem && <p className="text-sm text-muted-foreground">{formProblem}</p>}

                    {!formProblem && previewLoading && !previewCurrent && (
                        <div className="text-sm text-muted-foreground flex items-center gap-2" aria-live="polite">
                            <Loader2 className="w-4 h-4 animate-spin" /> Checking this with the engine…
                        </div>
                    )}

                    {!formProblem && previewError && (
                        <div role="alert" className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-loss text-sm">
                            <strong className="block">Preview unavailable</strong>{previewError}
                            <button type="button" className="block mt-2 underline" disabled={previewLoading} onClick={() => setRefreshTick(t => t + 1)}>Retry preview</button>
                        </div>
                    )}

                    {previewCurrent && (
                        <div className={previewLoading ? "opacity-60" : ""}>
                            <Row label="Risk level" value={LEVELS.find(level=>level.id===form.riskLevel)?.title ?? form.riskLevel} />
                            <Row label="Markets" value={marketScopeLabel(preview.market_scope ?? form.marketScope)} />
                            <Row label="Exchange" value={`${preview.exchange ?? selected?.broker_id?.toUpperCase() ?? "—"}`} />
                            <div className="flex justify-between items-center py-2 border-b border-border">
                                <span className="text-muted-foreground text-sm">Environment</span>
                                <span className={`text-xs font-bold px-2 py-1 rounded ${environment === "DEMO"
                                    ? "bg-blue-500/20 text-link" : "bg-amber-500/20 text-caution"}`}>
                                    {environment ?? "—"}{environment === "DEMO" ? " · no real money" : ""}
                                </span>
                            </div>
                            {preview.account ? (
                                <Row
                                    label="Account balance"
                                    hint={`${balanceStale ? "stale · " : ""}read ${ageLabel(preview.account.observed_at, now)}`}
                                    value={formatUsdt(preview.account.equity)}
                                />
                            ) : (
                                <Row label="Account balance" value="unavailable" />
                            )}
                            {money ? (
                                <>
                                    <Row label="Maximum per position" value={formatUsdt(decimalText(form.maxPositionUsdt))} />
                                    <Row label="Max simultaneous positions" value={String(money.max_positions)} />
                                    <Row label="Position-cap total" hint="Before account, margin and risk constraints" value={formatUsdt(String(Number(decimalText(form.maxPositionUsdt))*Number(money.max_positions)))} />
                                    <details className="text-xs text-muted-foreground py-2"><summary className="cursor-pointer">Risk and sizing details</summary>
                                    <Row label="Risk capital" value={formatUsdt(preview.effective_budget)} />
                                    <Row
                                        label="Risk per trade"
                                        hint={`${formatPct(money.effective_per_trade_risk_pct)} of risk capital, at the stop`}
                                        value={formatUsdt(money.risk_per_trade)}
                                    />
                                    <Row label="Open risk, all positions" hint={formatPct(money.max_open_risk_pct)} value={formatUsdt(money.max_open_risk)} />
                                    <Row label="Daily loss pause" hint={formatPct(money.daily_loss_pause_pct)} value={formatUsdt(money.daily_loss_pause)} />
                                    
                                    <Row label="Drawdown: size reduced" hint={formatPct(money.drawdown_reduce_pct)} value={formatUsdt(money.drawdown_reduce_threshold)} />
                                    <Row label="Drawdown: bot stops" hint={formatPct(money.drawdown_stop_pct)} value={formatUsdt(money.drawdown_stop_threshold)} />
                                    
                                    <Row label="Leverage" hint="does not multiply your position cap" value={`up to ${money.leverage_ceiling}x`} />
                                    <Row label="Typical position" hint={typicalPositionView(preview).hint} value={typicalPositionView(preview).value} />
                                    </details>
                                    {(preview.stop_distance_assumptions?.decisions_outside_engine_stop_limit ?? 0) > 0 && (
                                        <p className="text-xs text-muted-foreground py-2 border-b border-border">
                                            {preview.stop_distance_assumptions?.decisions_outside_engine_stop_limit} of the engine's last{" "}
                                            {preview.stop_distance_assumptions?.decisions_recorded} recorded signals had a stop wider than the{" "}
                                            {formatPct(preview.stop_distance_assumptions?.engine_stop_limit_pct)} maximum and would not have
                                            been traded.
                                        </p>
                                    )}
                                    {preview.sizing_advisory && <p className="text-xs text-caution py-2">{preview.sizing_advisory}</p>}
                                    {preview.minimum_deployable_budget && (
                                        <details className="text-xs text-muted-foreground py-2">
                                            <summary className="cursor-pointer">Position sizing details</summary>
                                            <div className="mt-1">Indicative risk capital for a wide-stop position: {formatUsdt(preview.minimum_deployable_budget)}.</div>
                                            <div>Orders that do not meet the venue minimum are skipped.</div>
                                        </details>
                                    )}
                                </>
                            ) : (
                                <p className="text-sm text-muted-foreground py-2">The money view is unavailable until the account balance can be read.</p>
                            )}
                            {preview.ceiling_conflict && (
                                <div className="mt-3 p-3 bg-blue-500/10 border border-blue-500/20 rounded-xl text-link text-xs flex gap-2">
                                    <Info className="w-4 h-4 flex-shrink-0" />
                                    <div>
                                        Effective risk ceiling: {formatPct(preview.ceiling_conflict.system_per_trade_risk_ceiling_pct)} per trade.
                                    </div>
                                </div>
                            )}
                            {balanceStale && (
                                <div role="alert" className="mt-3 p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-caution text-xs">
                                    {preview.account ? "The account balance is out of date." : "The account balance is unavailable."} Refresh the preview before deploying.
                                </div>
                            )}
                        </div>
                    )}

                    {previewCurrent && preview.can_deploy && preview.environment!=="DEMO" && <p role="alert">Deployment requires a verified demo environment.</p>}
                    <BlockerList blockers={blockers} />

                    {previewCurrent && preview.consent?.text && (
                        <label className="flex gap-3 items-start text-sm text-muted-foreground cursor-pointer">
                            <input
                                type="checkbox"
                                disabled={previewLoading || deploying || balanceStale || !preview.can_deploy}
                                checked={form.riskAcknowledged}
                                onChange={(e) => set("riskAcknowledged", e.target.checked)}
                                className="mt-1 h-5 w-5 shrink-0"
                            />
                            <span>{preview.consent.text}</span>
                        </label>
                    )}

                    {deployError && (
                        <div role="alert" className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-loss text-sm">{deployError}</div>
                    )}

                    <button
                        type="button"
                        onClick={handleDeploy}
                        disabled={!canDeploy}
                        className="w-full py-3 rounded-lg font-semibold text-sm flex items-center justify-center gap-2 transition-all bg-primary text-white disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                        {deploying ? <Loader2 className="w-5 h-5 animate-spin" /> : <Play className="w-5 h-5 fill-current" />}
                        {deploying ? "Deploying…" : environment === "DEMO" ? "Deploy demo bot" : "Deploy bot"}
                    </button>
                    {previewCurrent && preview.can_deploy && preview.environment === "DEMO" && !previewLoading && !balanceStale && blockers.length === 0 && !preview.consent?.text && (
                        <p role="alert" className="text-sm text-caution">Risk acknowledgement unavailable. Refresh the preview to continue.</p>
                    )}
                    {previewCurrent && preview.can_deploy && preview.environment === "DEMO" && preview.consent?.text && !previewLoading && !balanceStale && blockers.length === 0 && !form.riskAcknowledged && (
                        <p className="text-center text-xs text-muted-foreground">Tick the acknowledgement above to deploy.</p>
                    )}
                    {previewCurrent && preview.disclaimer && <p className="text-xs text-muted-foreground">{preview.disclaimer}</p>}
                </div>
            </div>
        </div>
    );
}

export default CatiDeployment;
