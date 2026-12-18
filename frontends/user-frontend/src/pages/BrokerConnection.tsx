import type {Broker} from "@/api/contracts";
import type {BrokerAccount} from "@/api/client";
import {ask} from "@/components/UI/feedback";
import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useReducedMotion, motion, AnimatePresence } from "framer-motion";
import {
    Shield, Zap, Search, ChevronRight, Check, AlertTriangle, RefreshCw,
    Trash2, Globe, Clock, Lock, X, Building2, ShieldCheck,
    Plus, MoreVertical, CheckCircle2, ExternalLink, AlertCircle, Wallet
} from "lucide-react";
import { api } from "../api/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import MultiAssetPanel from "../components/Broker/MultiAssetPanel";
import { brokerEnvironment } from "../lib/brokerEnvironment";
import { ConfirmationDialog } from "@/components/UI/ConfirmationDialog";


// --- Components ---
function CapitalSummary({ accountId }: { accountId: string }) {
    const { data: summary, isLoading, isError, refetch } = useQuery({
        queryKey: ["broker-capital", accountId],
        queryFn: () => api.getBrokerSummary(accountId),
        refetchInterval: 30000,
        retry: false
    });

    if (isLoading) return <div className="h-4 w-24 bg-muted animate-pulse rounded" />;

    if (!summary || !summary.capital) {
        if (isError || summary?.error) return <button type="button" className="text-xs text-link underline" onClick={()=>refetch()}>Balance unavailable. Retry</button>;
        return <span className="text-xs text-muted-foreground">Balance unavailable</span>;
    }

    const cap = summary.capital;
    const amount = (n: unknown) => typeof n === "number" && Number.isFinite(n)
        ? n.toLocaleString(undefined, { maximumSignificantDigits: 12 }) : "—";

    return (
        <div className="flex flex-col gap-1 text-right">
            <div className="flex items-center justify-end gap-2 text-sm font-bold">
                <Wallet className="w-3.5 h-3.5 text-muted-foreground" />
                <span>{amount(cap.total_equity)} <span className="text-xs text-muted-foreground font-normal">{cap.currency}</span></span>
            </div>
            <div className="text-xs text-muted-foreground flex items-center justify-end gap-2">
                <span title="Available Balance">Avail: {amount(cap.available_balance)}</span>
                <span className="text-border">|</span>
                <span className={`${cap.unrealized_pnl >= 0 ? 'text-gain' : 'text-loss'}`}>
                    PnL: {cap.unrealized_pnl > 0 ? '+' : ''}{amount(cap.unrealized_pnl)}
                </span>
            </div>
        </div>
    );
}

// --- Types ---
export default function BrokerConnection() {
    const reduceMotion = useReducedMotion();
    const navigate = useNavigate();
    const queryClient = useQueryClient();

    const [view, setView] = useState<"list" | "connect">("list");
    const [step, setStep] = useState<"selection" | "input" | "permissions" | "success" | "pairing">("selection");

    // Connection State
    const [selectedMarket, setSelectedMarket] = useState<"crypto" | "forex">("crypto");
    const [selectedBrokerId, setSelectedBrokerId] = useState<string | null>(null);
    // Default to DEMO (virtual funds); LIVE has to be chosen explicitly.
    const [environment, setEnvironment] = useState<"live" | "demo">("demo");

    const [accountId, setAccountId] = useState<string | null>(null);
    const [credentials, setCredentials] = useState<Record<string, string>>({});

    // Derive missing port defaults without a render-time state update.
    const ibkrDefaultPort = environment === "live"
        ? (credentials.bridge_mode === "gateway" ? "4001" : "7496")
        : (credentials.bridge_mode === "gateway" ? "4002" : "7497");

    // MT Pairing State (Magic Link Flow)
    const [pairingSessionId, setPairingSessionId] = useState<string | null>(null);
    const [pairingExpiresAt, setPairingExpiresAt] = useState<string | null>(null);

    // UI State
    const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
    // In-page notice (replaces window.alert) and confirmation dialog (replaces window.confirm).
    const [notice, setNotice] = useState<string | null>(null);
    const showNotice = (text: string) => setNotice(text);
    const [pendingAccountAction, setPendingAccountAction] = useState<{ type: "disconnect" | "delete"; id: string } | null>(null);
    const [accountActionBusy, setAccountActionBusy] = useState(false);

    // --- Queries ---
    const catalogQuery = useQuery({
        queryKey: ["broker-catalog"],
        queryFn: api.getBrokerCatalog,
    });

    // Filter brokers by market
    const filteredBrokers = catalogQuery.data?.brokers.filter((b: Broker) =>
        b.market_types.includes(selectedMarket)
    ) || [];

    const accountsQuery = useQuery({
        queryKey: ["broker-accounts"],
        queryFn: api.getBrokerAccounts,
    });
    const environmentLocked = !!accountId && accountsQuery.data?.accounts.some(
        (account: BrokerAccount) => account.id === accountId && account.status !== "draft");

    const [searchParams] = useSearchParams();
    const requested = searchParams.get("return_url");
    const returnUrl = requested && /^\/dashboard(?:[/?]|$)/.test(requested) ? requested : null;

    // --- Mutations ---
    const connectMutation = useMutation({
        mutationFn: api.startBrokerConnection,
        onSuccess: (data: { account_id: string }) => {
            setAccountId(data.account_id);
            setStep("input");
        }
    });

    const submitCredsMutation = useMutation({
        mutationFn: (creds: Record<string,string>) => api.submitBrokerCredentials(accountId!, creds, environment),
        onSuccess: () => {
            setCredentials({});
            if (returnUrl) {
                setTimeout(() => {
                    navigate(returnUrl);
                }, 1500);
            } else {
                setStep("permissions");
            }
            queryClient.invalidateQueries({ queryKey: ["broker-accounts"] });
        },
        onError: (error) => {
            showNotice(`Failed to submit credentials: ${error.message}`);
        }
    });

    const validateMutation = useMutation({
        mutationFn: () => api.validateBrokerConnection(accountId!),
        onSuccess: (data: { success: boolean; error?: string }) => {
            if (data.success) {
                setStep("success");
                queryClient.invalidateQueries({ queryKey: ["broker-accounts"] });
            } else {
                showNotice(`Validation failed: ${data.error || "Unknown error"}`);
            }
        },
        onError: (error) => {
            showNotice(`Validation failed: ${error.message}`);
        }
    });

    // Added for Test Connection Button (Phase 6 requirement)
    const testConnectionMutation = useMutation({
        mutationFn: () => api.testBrokerConnection({
            broker_id: selectedBrokerId!,
            credentials,
            environment
        }),
        onSuccess: (data) => {
            if (data.success || data.ok) {
                // If it's MT bridge, show details
                if (data.platform) {
                    const msg = `Connection Successful!\n\nPlatform: ${data.platform}\nAccount: ${data.account}\nBal: ${data.balance} ${data.currency}\nEquity: ${data.details?.equity}`;
                    showNotice(msg);
                } else {
                    showNotice("Connection Successful! You can now proceed to save.");
                }
            } else {
                showNotice(`Test failed: ${data.error}`);
            }
        },
        onError: (e) => showNotice(`Test Error: ${e instanceof Error ? e.message : "Request failed"}`)
    });

    // --- MT Pairing Logic (Magic Link) ---
    const createPairingMutation = useMutation({
        mutationFn: api.createMTPairingSession,
        onSuccess: (data: { expires_at: string; session_id: string }) => {
            setPairingSessionId(data.session_id);
            setPairingExpiresAt(data.expires_at);
            setStep("pairing");
        },
        onError: (err) => {
            showNotice((err instanceof Error && err.message) || "Failed to create pairing session");
        }
    });

    // Polling for pairing status (using session ID)
    const pairingQuery = useQuery({
        queryKey: ["mt-pairing", pairingSessionId],
        queryFn: () => api.getMTPairingStatus(pairingSessionId!),
        enabled: !!pairingSessionId && step === "pairing",
        refetchInterval: query => query.state.data?.status==="pending" || !query.state.data ? 2000 : false,
        retry: false
    });



    const displayedPairingStatus = pairingQuery.data?.status || "pending";

    const paired=pairingQuery.data;
    const finish=useMutation({
        mutationFn:api.finishPairing,
        retry:false,
        networkMode:"always",
        onSuccess:(id)=>{
            setAccountId(id);
            setPairingSessionId(null);
            setStep("success");
            queryClient.invalidateQueries({queryKey:["broker-accounts"]});
        },
        onError:()=>showNotice("Account creation could not be confirmed. Refresh your accounts before trying again.")
    });
    const verifyPairing=async()=>{
        if(!pairingSessionId||paired?.status!=="paired"||paired.broker_id!==selectedBrokerId||paired.environment!=="demo")return;
        if(!await ask("Link this MetaTrader demo session? Check the actual account environment in your terminal before proceeding.","Link account"))return;
        if(!(Date.parse(paired.expires_at)>Date.now()))return showNotice("Pairing expired. Start a new connection.");
        finish.mutate(pairingSessionId);
    };

    // Countdown effect
    const [timeLeft, setTimeLeft] = useState(0);
    useEffect(() => {
        if (step === "pairing" && pairingExpiresAt) {
            const tick = () => {
                const now = new Date().getTime();
                const exp = new Date(pairingExpiresAt).getTime();
                setTimeLeft(Math.max(0, exp - now));
            };
            tick();
            const interval=setInterval(tick,1000);
            return () => clearInterval(interval);
        }
    }, [step, pairingExpiresAt]);

    // --- Helpers ---
    const selectedBroker = catalogQuery.data?.brokers.find((b: Broker) => b.id === selectedBrokerId);

    const handleSelectBroker = (brokerId: string) => {
        // Force the market type to selectedMarket just in case, but usually follows broker
        const existingDraft = accountsQuery.data?.accounts.find(
            (a: BrokerAccount) => a.broker_id === brokerId && a.status === 'draft'
        );

        setSelectedBrokerId(brokerId);

        // MT Pairing Flow
        if (brokerId === "mt4" || brokerId === "mt5") {
            // Start pairing flow (Magic Link)
            finish.reset();
            createPairingMutation.mutate({ brokerId, environment:"demo" });
            return;
        }

        if (existingDraft) {
            setAccountId(existingDraft.id);
            setStep("input");
        } else {
            connectMutation.mutate({ broker_id: brokerId, market_type: selectedMarket, environment });
        }
    };


    const handleCredentialInput = (field: string, value: string) => {
        setCredentials(prev => ({ ...prev, [field]: value }));
    };

    const handleSubmitCredentials = () => {
        submitCredsMutation.mutate(credentials);
    };


    const handleDisconnect = (id: string) => {
        setPendingAccountAction({ type: "disconnect", id });
    };

    const confirmAccountAction = async () => {
        if (!pendingAccountAction) return;
        const { type, id } = pendingAccountAction;
        setAccountActionBusy(true);
        try {
            if (type === "disconnect") {
                await api.disconnectBrokerAccount(id);
            } else {
                await api.deleteBrokerAccount(id);
            }
            queryClient.invalidateQueries({ queryKey: ["broker-accounts"] });
        } catch (e) {
            const reason = e instanceof Error && e.message ? e.message : "Unknown error";
            showNotice(`Failed to ${type === "disconnect" ? "disconnect" : "remove"} the account: ${reason}`);
        } finally {
            setAccountActionBusy(false);
            setPendingAccountAction(null);
        }
    };

    const handleRevalidate = async (account:BrokerAccount) => {
        const bridge=["mt4","mt5","ibkr"].includes(account.broker_id);
        if(!bridge && !await ask("Revalidate this account? A successful check may activate pending credentials.","Revalidate"))return;
        setAccountActionBusy(true);
        try{
            const result=bridge?await api.testSavedBridge(account.id):await api.validateBrokerConnection(account.id);
            showNotice(result?.ok===true||result?.success===true||result?.status==="connected"?"Connection check passed. Confirm permissions separately.":"Connection could not be verified. Check account status.");
        }catch{showNotice("Unable to check the connection. Please retry.")}
        finally{
            queryClient.invalidateQueries({queryKey:["broker-accounts"]});
            setAccountActionBusy(false);
        }
    };

    const resetFlow = () => {
        setView("list");
        setStep("selection");
        setSelectedBrokerId(null);
        setAccountId(null);
        setCredentials({});
        setEnvironment("demo");
    }

    // --- Render Scenarios ---

    const noticeIsProblem = notice !== null && /fail|error|unable|invalid|expired/i.test(notice);
    const overlays = (
        <>
            {notice !== null && (
                <div
                    role={noticeIsProblem ? "alert" : "status"}
                    className={`fixed top-20 right-4 z-50 max-w-sm rounded-xl border px-4 py-3 text-sm shadow-2xl bg-card flex items-start gap-3 ${noticeIsProblem ? "border-red-500/40 text-loss" : "border-green-500/40 text-foreground"}`}
                >
                    <span className="flex-1 whitespace-pre-line">{notice}</span>
                    <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss" className="shrink-0 hover:opacity-70">
                        <X className="w-4 h-4" />
                    </button>
                </div>
            )}
            <ConfirmationDialog
                isOpen={pendingAccountAction !== null}
                onClose={() => { if (!accountActionBusy) setPendingAccountAction(null); }}
                onConfirm={confirmAccountAction}
                title={pendingAccountAction?.type === "delete" ? "Remove this account?" : "Disconnect this broker?"}
                message={pendingAccountAction?.type === "delete"
                    ? "The account will be permanently removed from CF TradeX. This cannot be undone. It does not close open positions or delete the API key on the exchange."
                    : "Bots using this account will no longer be able to trade. Disconnecting does not close open positions on the exchange."}
                confirmLabel={pendingAccountAction?.type === "delete" ? "Remove account" : "Disconnect"}
                variant={pendingAccountAction?.type === "delete" ? "danger" : "warning"}
                isLoading={accountActionBusy}
            />
        </>
    );

    if (view === "list") {
        const hasAccounts = accountsQuery.data?.accounts && accountsQuery.data.accounts.length > 0;

        return (
            <div className="max-w-7xl mx-auto space-y-10 p-6" onClick={() => setActiveMenuId(null)}>
                {overlays}

                {/* Header Section */}
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-border/40">
                    <div>
                        <h1 className="text-4xl font-extrabold tracking-tight text-foreground">
                            Broker connections
                        </h1>
                        <p className="text-muted-foreground mt-2 text-lg max-w-2xl">
                            Review account environments, permissions and connection status before deploying.
                        </p>
                    </div>
                    <button
                        onClick={() => setView("connect")}
                        className="group flex items-center gap-3 bg-primary text-primary-foreground px-6 py-3 rounded-full font-semibold shadow-xl shadow-primary/25 hover:shadow-2xl hover:shadow-primary/40 hover:-translate-y-0.5 transition-all text-sm"
                    >
                        <Plus className="w-5 h-5 group-hover:rotate-90 transition-transform" />
                        Connect New Broker
                    </button>
                </div>

                {/* Status Cards */}
                {catalogQuery.isError&&<button onClick={()=>catalogQuery.refetch()}>Broker catalog unavailable. Retry</button>}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="bg-card border border-border/50 rounded-2xl p-6 backdrop-blur-sm shadow-sm relative overflow-hidden group">
                        <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
                            <ShieldCheck className="w-24 h-24 text-gain" />
                        </div>
                        <div className="flex items-center gap-3 mb-2 relative z-10">
                            <div className="p-2 bg-green-500/10 rounded-lg">
                                <ShieldCheck className="w-5 h-5 text-gain" />
                            </div>
                            <span className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Active</span>
                        </div>
                        <div className="text-4xl font-bold relative z-10">
                            {accountsQuery.data?.accounts.filter((a: BrokerAccount) => a.status === 'connected').length ?? "—"}
                        </div>
                    </div>
                    <div className="bg-card border border-border/50 rounded-2xl p-6 backdrop-blur-sm shadow-sm relative overflow-hidden group">
                        <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
                            <Building2 className="w-24 h-24 text-link" />
                        </div>
                        <div className="flex items-center gap-3 mb-2 relative z-10">
                            <div className="p-2 bg-blue-500/10 rounded-lg">
                                <Building2 className="w-5 h-5 text-link" />
                            </div>
                            <span className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Supported</span>
                        </div>
                        <div className="text-4xl font-bold relative z-10">
                            {catalogQuery.data?.brokers.length ?? "—"}
                        </div>
                    </div>
                </div>

                {/* Accounts List */}
                <div className="space-y-6">
                    <h2 className="text-xl font-bold flex items-center gap-2">
                        <Globe className="w-5 h-5 text-link" /> Your Connections
                    </h2>

                    {accountsQuery.isError?<button onClick={()=>accountsQuery.refetch()}>Accounts unavailable. Retry</button>:accountsQuery.isLoading ? (
                        <div className="space-y-4">
                            {[1, 2].map(i => (
                                <div key={`skeleton-${i}`} className="h-24 bg-muted/40 animate-pulse rounded-2xl" />
                            ))}
                        </div>
                    ) : !hasAccounts ? (
                        <div className="text-center py-20 border-2 border-dashed border-border/40 rounded-3xl bg-muted/5 flex flex-col items-center justify-center group hover:bg-muted/10 transition-colors cursor-pointer" onClick={() => setView("connect")}>
                            <div className="w-20 h-20 bg-muted/50 rounded-full flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                                <Plus className="w-10 h-10 text-muted-foreground/50" />
                            </div>
                            <h3 className="text-xl font-semibold mb-2">No brokers connected yet</h3>
                            <p className="text-muted-foreground max-w-sm mx-auto mb-8">
                                Connect an exchange account to get started with automated trading strategies.
                            </p>
                            <button className="text-link font-bold hover:underline flex items-center gap-2">
                                Connect now <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 gap-4">
                            {accountsQuery.data?.accounts.map((account: BrokerAccount) => (
                                <motion.div
                                    initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    key={account.id}
                                    className="group bg-card hover:bg-accent/5 border border-border/50 rounded-2xl p-5 flex flex-col md:flex-row md:flex-wrap items-center justify-between gap-6 hover:shadow-lg hover:border-primary/20 transition-all cursor-default"
                                >
                                    <div className="flex items-center gap-5 w-full md:w-auto">
                                        <div className="w-16 h-16 rounded-2xl bg-card shadow-sm flex items-center justify-center shrink-0 p-3 relative overflow-hidden">
                                            {/* We could use real logos here if available */}
                                            {catalogQuery.data?.brokers.find((b: Broker) => b.id === account.broker_id)?.logo ? (
                                                <img src={catalogQuery.data?.brokers.find((b: Broker) => b.id === account.broker_id)?.logo} alt={account.broker_id} className="w-full h-full object-contain" />
                                            ) : (
                                                <Building2 className="w-8 h-8 text-black/20" />
                                            )}

                                            <div className={`absolute bottom-0 left-0 right-0 h-1 ${account.status === 'connected' ? 'bg-green-500' : 'bg-yellow-500'}`} />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center justify-between mb-1">
                                                <h3 className="font-bold text-lg truncate text-accent-foreground">{account.label || "Broker Account"}</h3>
                                                <div className="flex items-center gap-2">
                                                    {account.environment === 'testnet' || account.environment === 'demo' ? (
                                                        <span className="bg-purple-500/10 text-link px-2 py-0.5 rounded text-[10px] uppercase font-bold border border-purple-500/20">TESTNET</span>
                                                    ) : null}
                                                </div>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
                                                <div className="flex items-center gap-1.5">
                                                    <div className={`w-2 h-2 rounded-full ${account.status === 'connected' ? 'bg-green-500 animate-pulse' : account.status === 'restricted' ? 'bg-yellow-500' : 'bg-red-500'}`} />
                                                    <span className="capitalize font-medium text-foreground">{account.status}</span>
                                                </div>
                                                <span className="text-border">|</span>
                                                <span className="text-xs uppercase">{account.environment || "unknown · assume live"}</span>
                                                <span className="text-border">|</span>
                                                <span>{account.market_type || "Market unconfirmed"}</span>
                                            </div>

                                            {(account.status === 'restricted' || account.status === 'error') && account.last_error_message && (
                                                <div className="mt-3 text-xs bg-red-500/10 border border-red-500/20 text-loss p-2 rounded-lg flex items-start gap-2">
                                                    <span className="shrink-0 mt-0.5">⚠️</span>
                                                    <span>{account.last_error_message}</span>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Capital Section */}
                                    {account.status === 'connected' && (
                                        <div className="px-3 py-2 border-l border-border/50">
                                            <CapitalSummary accountId={account.id} />
                                        </div>
                                    )}

                                    {/* CATI Section 21: markets, permission health, topology, routing policy, transfers */}
                                    {account.status === 'connected' && (
                                        <div className="w-full md:basis-full order-last">
                                            <MultiAssetPanel accountId={account.id} />
                                        </div>
                                    )}

                                    <div className="flex items-center gap-3 w-full md:w-auto justify-end relative">
                                        {/* Resume Setup Button for Drafts */}
                                        <button
                                            onClick={() => {
                                                setSelectedBrokerId(account.broker_id);
                                                setAccountId(account.id);
                                                setEnvironment(brokerEnvironment(account.environment || 'live'));
                                                setCredentials({});
                                                setStep("input");
                                                setView("connect");
                                            }}
                                            className="px-4 py-2 bg-primary text-primary-foreground text-sm font-semibold rounded-lg"
                                        >
                                            {account.status === 'draft' ? 'Resume Setup' : 'Update Credentials'}
                                        </button>
                                        <div className="relative"
                                            onBlur={e=>{if(e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))setActiveMenuId(null)}}
                                            onKeyDown={e=>{
                                                if(e.key==="Escape"){
                                                    setActiveMenuId(null);
                                                    e.currentTarget.querySelector("button")?.focus();
                                                }
                                            }}>
                                            <button
                                                aria-label={`Account actions for ${account.label || account.broker_id}`}
                                                aria-expanded={account.id===activeMenuId}
                                                onClick={(e) => { e.stopPropagation(); setActiveMenuId(activeMenuId === account.id ? null : account.id); }}
                                                className="p-2 hover:bg-muted rounded-full transition-colors relative"
                                            >
                                                <MoreVertical className="w-5 h-5 text-muted-foreground" />
                                            </button>

                                            <AnimatePresence>
                                                {activeMenuId === account.id && (
                                                    <motion.div
                                                        initial={reduceMotion ? false : { opacity: 0, scale: 0.95, y: 5 }}
                                                        animate={{ opacity: 1, scale: 1, y: 0 }}
                                                        exit={reduceMotion ? undefined : { opacity: 0, scale: 0.95, y: 5 }}
                                                        className="absolute right-0 mt-2 w-52 bg-card border border-border rounded-xl shadow-xl z-20 overflow-hidden"
                                                    >
                                                        <button
                                                            disabled={accountActionBusy} onClick={() => handleRevalidate(account)}
                                                            className="w-full text-left px-4 py-3 text-sm hover:bg-muted/50 transition-colors flex items-center gap-3 font-medium"
                                                        >
                                                            <RefreshCw className="w-4 h-4 text-link" /> Check Connection
                                                        </button>
                                                        <div className="h-px bg-border/50 mx-2" />
                                                        {account.status !== 'disconnected' && (
                                                            <button
                                                                onClick={() => handleDisconnect(account.id)}
                                                                className="w-full text-left px-4 py-3 text-sm text-caution hover:bg-yellow-500/10 transition-colors flex items-center gap-3 font-medium"
                                                            >
                                                                <Zap className="w-4 h-4" /> Disconnect
                                                            </button>
                                                        )}

                                                        {(account.status === 'disconnected' || account.status === 'draft' || account.status === 'restricted') && (
                                                            <button
                                                                onClick={() => setPendingAccountAction({ type: "delete", id: account.id })}
                                                                className="w-full text-left px-4 py-3 text-sm text-destructive hover:bg-destructive/5 transition-colors flex items-center gap-3 font-medium"
                                                            >
                                                                <Trash2 className="w-4 h-4" /> Remove
                                                            </button>
                                                        )}
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </div>
                                    </div>
                                </motion.div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        );
    }

    // --- Connect Container ---

    // Step Content Renderer
    const renderStepContent = () => {
        if (step === "selection") {
            return (
                <motion.div
                    key="selection"
                    initial={reduceMotion ? false : { opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={reduceMotion ? undefined : { opacity: 0, x: -20 }}
                    className="space-y-6"
                >
                    {/* Market Toggle */}
                    <div className="flex p-1 bg-muted/40 rounded-xl mb-4">
                        <button
                            onClick={() => setSelectedMarket("crypto")}
                            className={`flex-1 py-3 text-sm font-bold rounded-lg transition-all ${selectedMarket === 'crypto' ? 'bg-background shadow-sm text-foreground ring-1 ring-border/50' : 'text-muted-foreground hover:bg-muted/50'}`}
                        >
                            Crypto
                        </button>
                        <button
                            onClick={() => setSelectedMarket("forex")}
                            className={`flex-1 py-3 text-sm font-bold rounded-lg transition-all ${selectedMarket === 'forex' ? 'bg-background shadow-sm text-foreground ring-1 ring-border/50' : 'text-muted-foreground hover:bg-muted/50'}`}
                        >
                            Forex
                        </button>
                    </div>

                    <div className="space-y-4">
                        {filteredBrokers.length === 0 && (
                            <div className="text-center py-10 text-muted-foreground">
                                No brokers available for {selectedMarket}.
                            </div>
                        )}
                        {filteredBrokers.map((broker: Broker) => (
                            <div
                                key={broker.id}
                                className={`relative rounded-xl border transition-all ${broker.is_available
                                    ? "border-border/60 hover:border-primary/50 hover:shadow-lg bg-card hover:bg-accent/5 cursor-pointer group"
                                    : "border-border/30 bg-muted/20 opacity-70 cursor-not-allowed"
                                    }`}
                                onClick={() => {
                                    if (broker.is_available && !createPairingMutation.isPending) {
                                        handleSelectBroker(broker.id);
                                    }
                                }}
                            >
                                <div className="p-5 flex items-center gap-5">
                                    <div className={`w-14 h-14 rounded-xl flex items-center justify-center shrink-0 border ${broker.is_available ? 'bg-card border-border/20 shadow-sm' : 'bg-muted border-transparent'}`}>
                                        {broker.logo ? (
                                            <img src={broker.logo} alt={broker.name} className="w-10 h-10 object-contain" />
                                        ) : (
                                            <Globe className="w-8 h-8 text-black/20" />
                                        )}
                                    </div>

                                    <div className="flex-1">
                                        <div className="flex items-center gap-2">
                                            <h3 className="font-bold text-lg">{broker.name}</h3>
                                            {!broker.is_available && (
                                                <span className="px-2 py-0.5 bg-muted text-muted-foreground text-[10px] font-bold uppercase rounded-md">
                                                    Unavailable
                                                </span>
                                            )}
                                            {broker.is_available && (
                                                <span className="px-2 py-0.5 bg-green-500/10 text-gain text-[10px] font-bold uppercase rounded-md border border-green-500/20">
                                                    Available
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-sm text-muted-foreground mt-0.5">
                                            {broker.market_types.filter(m => m === selectedMarket).join(", ")} trading
                                            {broker.features.includes("futures") && " (Futures Only)"}
                                        </p>
                                    </div>

                                    <div className="shrink-0 flex items-center">
                                        {broker.is_available ? (
                                            <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                                                <button type="button" disabled={createPairingMutation.isPending} aria-label={`Connect ${broker.name}`} className="p-2"><ChevronRight className="w-5 h-5" /></button>
                                            </div>
                                        ) : (
                                            <Lock className="w-5 h-5 text-muted-foreground/30" />
                                        )}
                                    </div>
                                </div>

                                {/* Signup Link Footer */}
                                <div className="px-5 py-3 border-t border-border/30 bg-muted/10 flex justify-between items-center text-xs">
                                    <span className="text-muted-foreground font-medium">features: {broker.features.slice(0, 3).join(", ")}</span>
                                    {broker.signup_url && (
                                        <a
                                            href={broker.signup_url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={(e) => { e.stopPropagation(); }}
                                            className="flex items-center gap-1 text-link hover:underline font-semibold"
                                        >
                                            Create Account <ExternalLink className="w-3 h-3" />
                                        </a>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                    <div className="text-center text-xs text-muted-foreground">
                        More exchanges are added regularly. Check back soon.
                    </div>
                </motion.div>
            );
        }

        if (step === "pairing" && selectedBroker) {
            const minutes = Math.floor(timeLeft / 60000);
            const seconds = Math.floor((timeLeft % 60000) / 1000);
            const copySession=async()=>{
                if(!pairingSessionId||timeLeft<=0||displayedPairingStatus!=="pending")return;
                try{
                    await navigator.clipboard.writeText(pairingSessionId);
                    showNotice("Session ID copied. Paste it only in your trusted connector.");
                }catch{showNotice("Clipboard unavailable. Allow clipboard access and retry.")}
            };

            return (
                <motion.div
                    key="pairing"
                    initial={reduceMotion ? false : { opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={reduceMotion ? undefined : { opacity: 0, x: -20 }}
                    className="space-y-6"
                >
                    <div className="flex items-center gap-4 pb-6 border-b border-border/40">
                        <div className="w-12 h-12 rounded-xl bg-card border border-border/20 shadow-sm flex items-center justify-center shrink-0">
                            {selectedBroker.logo ? (
                                <img src={selectedBroker.logo} alt={selectedBroker.name} className="w-8 h-8 object-contain" />
                            ) : (
                                <Globe className="w-6 h-6 text-black/20" />
                            )}
                        </div>
                        <div>
                            <h2 className="text-xl font-bold">Connect {selectedBroker.name}</h2>
                            <div className="text-sm text-muted-foreground">Two simple steps to connect your trading platform</div>
                        </div>
                    </div>

                    <p>Demo pairing only. Keep the one-time session ID private.</p>
                    {pairingQuery.isError && <p role="alert">Connector status unavailable. Retrying…</p>}
                    {displayedPairingStatus==="expired" && <p role="alert">Pairing expired. Cancel and start a new connection.</p>}
                    {/* 3-State Wizard */}
                    <div className="bg-card border border-border/50 rounded-xl p-8 space-y-6">

                        {displayedPairingStatus === "pending" && <div className="space-y-4">
                            <h3 className="font-bold">Pair an installed Windows connector</h3>
                            <p>Open the trusted connector on the machine running MetaTrader. Use a version that asks for a session ID. Older versions that require a pairing code are incompatible.</p>
                            <p>Connector download unavailable. Contact support if you need the current installer.</p>
                            <p className="flex items-center gap-2"><Clock size={16}/> {timeLeft>0?`Time remaining ${minutes}:${String(seconds).padStart(2,"0")}`:"Session expired or awaiting expiry check"}</p>
                            <button className="cx-action" disabled={!pairingSessionId || !(timeLeft>0) || pairingQuery.isError} onClick={copySession}>Copy session ID</button>
                            <p role="status">Waiting for the connector…</p>
                        </div>}
                        {displayedPairingStatus === "paired" && (
                            <div className="text-center space-y-6">
                                <div className="w-20 h-20 mx-auto bg-green-500/10 rounded-full flex items-center justify-center">
                                    <CheckCircle2 className="w-10 h-10 text-gain" />
                                </div>
                                <div>
                                    <h3 className="text-2xl font-bold mb-2 text-gain">Connector paired</h3>
                                    <p className="text-muted-foreground">
                                        {paired?.broker_id.toUpperCase()} · {paired?.environment} · account ending {String(paired?.account?.login||"").slice(-4)||"unknown"}. Verify the account in your terminal.
                                    </p>
                                    <button className="cx-action mt-4" disabled={finish.isPending||finish.isError||paired?.broker_id!==selectedBrokerId||paired?.environment!=="demo"||timeLeft<=0} onClick={verifyPairing}>Verify and link account</button>
                                    <p className="text-muted-foreground">Trading permissions require separate verification.
                                    </p>
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="flex justify-start pt-4">
                        <button
                            disabled={finish.isPending} onClick={() => {
                                setStep("selection");
                                setPairingSessionId(null);
                            }}
                            className="px-6 h-12 rounded-xl text-sm font-semibold hover:bg-destructive/10 hover:text-destructive transition-colors text-muted-foreground"
                        >
                            Cancel
                        </button>
                    </div>
                </motion.div>
            );
        }

        if (step === "input" && selectedBroker) {

            // IBKR Configured Flow
            if (selectedBroker.id === "ibkr") {
                const updateIbkrConfig = (key: string, value: string) => {
                    setCredentials(prev => ({ ...prev, [key]: value }));
                };

                // Missing connection values use the derived LIVE defaults.
                const handleTestIBKR = async () => {
                    try {
                        const config = {
                            host: credentials.host || "127.0.0.1",
                            port: parseInt(credentials.port || ibkrDefaultPort),
                            client_id: parseInt(credentials.client_id || "1"),
                            bridge_mode: credentials.bridge_mode || "tws",
                            test: true
                        };
                        // We use linkBroker but maybe we need a distinct "test" flag? 
                        // The current backend connects immediately. If it fails, it returns status="unreachable".
                        // So calling linkBroker IS testing the connection.

                        const data = await api.linkBroker("ibkr", config);
                        if (data.status === "connected") {
                            showNotice("Connection Successful! TWS is reachable and accounts were found.");
                        } else {
                            showNotice(`Connection Failed: ${data.message}`);
                        }
                    } catch (e) {
                        showNotice(`Test Error: ${e instanceof Error ? e.message : "Request failed"}`);
                    }
                };

                const handleConnectIBKR = async () => {
                    try {
                        const config = {
                            host: credentials.host || "127.0.0.1",
                            port: parseInt(credentials.port || ibkrDefaultPort),
                            client_id: parseInt(credentials.client_id || "1"),
                            bridge_mode: credentials.bridge_mode || "tws"
                        };

                        const data = await api.linkBroker("ibkr", config);

                        if (data.status === "connected") {
                            queryClient.invalidateQueries({ queryKey: ["broker-accounts"] });
                            setStep("success");
                        } else {
                            showNotice(`Connection Failed: ${data.message || "Unknown error"}`);
                        }
                    } catch (e) {
                        showNotice(`Error: ${e instanceof Error ? e.message : "Request failed"}`);
                    }
                };

                return (
                    <motion.div
                        key="ibkr-connect"
                        initial={reduceMotion ? false : { opacity: 0, x: 20 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={reduceMotion ? undefined : { opacity: 0, x: -20 }}
                        className="space-y-6"
                    >
                        <div className="flex items-center gap-4 pb-6 border-b border-border/40">
                            <div className="w-12 h-12 rounded-xl bg-card border border-border/20 shadow-sm flex items-center justify-center shrink-0">
                                <img src={selectedBroker.logo} alt="IBKR" className="w-8 h-8 object-contain" />
                            </div>
                            <div>
                                <h2 className="text-xl font-bold">Connect Interactive Brokers</h2>
                                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                    <span>Target Environment:</span>
                                    <div className="flex p-0.5 bg-muted/40 rounded-lg">
                                        <button
                                            disabled={environmentLocked}
                                            onClick={() => setEnvironment("live")}
                                            className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${environment === 'live' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:bg-muted/50'}`}
                                        >
                                            LIVE
                                        </button>
                                        {<button
                                            disabled={environmentLocked}
                                            onClick={() => setEnvironment("demo")}
                                            className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${environment === 'demo' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:bg-muted/50'}`}
                                        >
                                            DEMO
                                        </button>}
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="bg-card border border-border/50 rounded-xl p-6 space-y-6">

                            {/* Bridge Mode */}
                            <div className="space-y-3">
                                <label className="text-sm font-semibold text-foreground/80">Connection Mode</label>
                                <div className="grid grid-cols-2 gap-4">
                                    <button
                                        onClick={() => {
                                            updateIbkrConfig("bridge_mode", "tws");
                                            // Auto-update port
                                            updateIbkrConfig("port", environment === "demo" ? "7497" : "7496");
                                        }}
                                        className={`p-4 rounded-xl border-2 text-left transition-all ${credentials.bridge_mode !== 'gateway' // Default TWS
                                            ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                                            : 'border-border/50 hover:border-border hover:bg-muted/5'}`}
                                    >
                                        <div className="font-bold mb-1">Trader Workstation (TWS)</div>
                                        <div className="text-xs text-muted-foreground">Desktop App. Requires API enabled.</div>
                                    </button>

                                    <button
                                        onClick={() => {
                                            updateIbkrConfig("bridge_mode", "gateway");
                                            updateIbkrConfig("port", environment === "demo" ? "4002" : "4001");
                                        }}
                                        className={`p-4 rounded-xl border-2 text-left transition-all ${credentials.bridge_mode === 'gateway'
                                            ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                                            : 'border-border/50 hover:border-border hover:bg-muted/5'}`}
                                    >
                                        <div className="font-bold mb-1">IB Gateway</div>
                                        <div className="text-xs text-muted-foreground">Lightweight API Gateway.</div>
                                    </button>
                                </div>
                            </div>

                            {catalogQuery.isError&&<button onClick={()=>catalogQuery.refetch()}>Broker catalog unavailable. Retry</button>}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                {/* Host */}
                                <div className="space-y-2">
                                    <label className="text-sm font-semibold text-foreground/80">Host IP</label>
                                    <input
                                        type="text"
                                        value={credentials.host || "127.0.0.1"}
                                        onChange={(e) => updateIbkrConfig("host", e.target.value)}
                                        className="w-full h-11 rounded-lg border border-input bg-background/50 px-3 text-sm font-mono"
                                    />
                                </div>

                                {/* Port */}
                                <div className="space-y-2">
                                    <label className="text-sm font-semibold text-foreground/80">Port</label>
                                    <input
                                        type="number"
                                        value={credentials.port || ibkrDefaultPort}
                                        onChange={(e) => updateIbkrConfig("port", e.target.value)}
                                        className="w-full h-11 rounded-lg border border-input bg-background/50 px-3 text-sm font-mono"
                                    />
                                    <div className="text-[10px] text-muted-foreground">
                                        Defaults: TWS(7496/7497), Gateway(4001/4002)
                                    </div>
                                </div>

                                {/* Client ID */}
                                <div className="space-y-2">
                                    <label className="text-sm font-semibold text-foreground/80">Client ID</label>
                                    <input
                                        type="number"
                                        value={credentials.client_id || "1"}
                                        onChange={(e) => updateIbkrConfig("client_id", e.target.value)}
                                        className="w-full h-11 rounded-lg border border-input bg-background/50 px-3 text-sm font-mono"
                                    />
                                    <div className="text-[10px] text-muted-foreground">
                                        Must be unique per connection. 0 is reserved.
                                    </div>
                                </div>
                            </div>

                            <div className="bg-blue-500/5 border border-blue-500/10 rounded-xl p-4 flex gap-3 text-sm">
                                <Search className="w-5 h-5 text-link shrink-0" />
                                <div className="text-link dark:text-link opacity-90">
                                    Ensure <b>ActiveX and Socket Clients</b> are enabled in TWS/Gateway API Settings.
                                    Add <b>127.0.0.1</b> to the Trusted IPs list if connecting locally.
                                </div>
                            </div>

                        </div>

                        <div className="flex gap-3 pt-4">
                            <button
                                onClick={() => setStep("selection")}
                                className="px-6 h-12 rounded-xl text-sm font-semibold hover:bg-muted transition-colors text-muted-foreground"
                            >
                                Back
                            </button>

                            <button
                                onClick={handleTestIBKR}
                                className="px-6 h-12 rounded-xl text-sm font-semibold bg-blue-500/10 text-link hover:bg-blue-500/20 transition-all border border-blue-500/20"
                            >
                                Test Connection
                            </button>

                            <button
                                onClick={handleConnectIBKR}
                                className="flex-1 h-12 bg-red-700 hover:bg-red-700 text-white rounded-xl font-bold shadow-lg shadow-red-900/20 transition-all flex items-center justify-center gap-2"
                            >
                                Save & Connect <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>
                    </motion.div>
                );
            }

            return (
                <motion.div
                    key="input"
                    initial={reduceMotion ? false : { opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={reduceMotion ? undefined : { opacity: 0, x: -20 }}
                    className="space-y-6"
                >
                    <div className="flex items-center gap-4 pb-6 border-b border-border/40">
                        <div className="w-12 h-12 rounded-xl bg-card border border-border/20 shadow-sm flex items-center justify-center shrink-0">
                            {selectedBroker.logo ? (
                                <img src={selectedBroker.logo} alt={selectedBroker.name} className="w-8 h-8 object-contain" />
                            ) : (
                                <Globe className="w-6 h-6 text-black/20" />
                            )}
                        </div>
                        <div>
                            <h2 className="text-xl font-bold">{selectedBroker.name}</h2>
                            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                <span>Connecting to</span>
                                <span className="px-1.5 py-0.5 bg-muted rounded text-xs font-mono uppercase text-foreground">{environment}</span>
                                <span>environment</span>
                            </div>
                        </div>
                    </div>

                    {/* Signup Prompt */}
                    {selectedBroker.signup_url && (
                        <div className="bg-blue-500/5 border border-blue-500/10 rounded-xl p-4 flex gap-3 text-sm">
                            <AlertCircle className="w-5 h-5 text-link shrink-0" />
                            <div className="text-link">
                                Don't have a <b>{selectedBroker.name}</b> account yet?{' '}
                                <a href={selectedBroker.signup_url} target="_blank" rel="noopener noreferrer" className="font-bold hover:underline">
                                    Sign up here &rarr;
                                </a>
                            </div>
                        </div>
                    )}

                    {/* Environment Toggle */}
                    <div className="flex p-1 bg-muted/40 rounded-lg">
                        <button
                            disabled={environmentLocked}
                            onClick={() => setEnvironment("live")}
                            className={`flex-1 py-2 text-sm font-semibold rounded-md transition-all ${environment === 'live' ? 'bg-background shadow-sm text-foreground ring-1 ring-border/50' : 'text-muted-foreground hover:bg-muted/50'}`}
                        >
                            LIVE — real money
                        </button>
                        {<button
                            disabled={environmentLocked}
                            onClick={() => setEnvironment("demo")}
                            className={`flex-1 py-2 text-sm font-semibold rounded-md transition-all ${environment === 'demo' ? 'bg-background shadow-sm text-foreground ring-1 ring-border/50' : 'text-muted-foreground hover:bg-muted/50'}`}
                        >
                            DEMO — virtual funds
                        </button>}
                    </div>

                    {/* API key safety notice */}
                    <div role="note" className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 flex gap-3 text-sm">
                        <AlertTriangle className="w-5 h-5 text-caution shrink-0" />
                        <div>
                            <p className="font-bold">Before you paste an API key</p>
                            <ul className="list-disc ml-4 mt-1 space-y-1 text-muted-foreground">
                                <li>Create a key with <b>trading permission only</b>.</li>
                                <li><b>NEVER enable withdrawals</b> on a key you give to any third party, including us.</li>
                                <li>Restrict the key to specific IP addresses where your exchange allows it.</li>
                                <li>Use a DEMO / testnet key first. LIVE keys trade real money.</li>
                            </ul>
                        </div>
                    </div>

                    <div className="space-y-5">
                        {selectedBroker.auth_fields.map((field) => (
                            <div key={field.name} className="space-y-2">
                                <div className="flex justify-between items-center">
                                    <label className="text-sm font-semibold text-foreground/80">{field.label}</label>
                                    {field.required && <span className="text-[10px] font-bold text-link uppercase bg-primary/10 px-1.5 py-0.5 rounded">Required</span>}
                                </div>
                                {field.type === 'select' && field.options ? (
                                    <div className="relative">
                                        <select
                                            value={credentials[field.name] || (typeof field.options[0]==="string"?field.options[0]:field.options[0]?.value) || ''}
                                            onChange={(e) => handleCredentialInput(field.name, e.target.value)}
                                            className="flex h-12 w-full rounded-xl border border-input bg-card/50 px-4 py-3 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 transition-all font-mono appearance-none"
                                        >
                                            {field.options.map((opt) => (
                                                <option key={typeof opt==="string"?opt:opt.value} value={typeof opt==="string"?opt:opt.value}>
                                                    {typeof opt==="string"?opt:opt.label}
                                                </option>
                                            ))}
                                        </select>
                                        <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground">
                                            <ChevronRight className="w-4 h-4 rotate-90" />
                                        </div>
                                    </div>
                                ) : (
                                    <input
                                        aria-label={field.label} type={/key|secret|password|token/i.test(field.name)?"password":field.type}
                                        value={credentials[field.name] || ''}
                                        onChange={(e) => handleCredentialInput(field.name, e.target.value)}
                                        className="flex h-12 w-full rounded-xl border border-input bg-card/50 px-4 py-3 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 transition-all font-mono"
                                        placeholder={`Paste your ${field.label} here`}
                                        spellCheck={false}
                                        autoComplete="off"
                                        autoCorrect="off"
                                        autoCapitalize="off"
                                        data-lpignore="true"
                                    />
                                )}
                                {field.help && (
                                    <p className="text-[11px] text-muted-foreground px-1">{field.help}</p>
                                )}
                            </div>
                        ))}
                    </div>

                    {/* KYC Warning for OANDA/Forex Live */}
                    {selectedBroker.id === 'oanda' && environment === 'live' && (
                        <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-xl p-4 flex gap-3 text-sm mt-4">
                            <Shield className="w-5 h-5 text-caution shrink-0" />
                            <div className="text-caution dark:text-caution">
                                <p className="font-bold">KYC Verification Required</p>
                                <p className="mt-1 opacity-90">
                                    Live Forex trading requires identity verification. Ensure your OANDA account is fully verified before connecting, otherwise orders may be rejected.
                                </p>
                            </div>
                        </div>
                    )}

                    {/* MT4/MT5 Bridge Info Box */}
                    {['mt4', 'mt5'].includes(selectedBroker.id) && (
                        <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-4 flex gap-3 text-sm mt-4">
                            <AlertTriangle className="w-5 h-5 text-link shrink-0" />
                            <div className="text-link dark:text-link">
                                <p className="font-bold">Bridge Requirement</p>
                                <ul className="list-disc ml-4 mt-1 opacity-90 space-y-1">
                                    <li>You must run MT4/MT5 Bridge on a Windows VPS or a publicly reachable machine.</li>
                                    <li>If you run locally, you need port forwarding (e.g. ngrok) or a tunnel to make the bridge accessible to the bot.</li>
                                </ul>
                            </div>
                        </div>
                    )}

                    <div className="pt-2">
                        <div className="flex items-center gap-2 mb-6 text-xs text-muted-foreground bg-muted/30 p-3 rounded-lg border border-border/40">
                            <Lock className="w-3 h-3" />
                            Your credentials are encrypted at rest.
                        </div>

                        <div className="flex gap-3">
                            <button
                                onClick={() => setStep("selection")}
                                className="px-6 h-12 rounded-xl text-sm font-semibold hover:bg-muted transition-colors text-muted-foreground"
                            >
                                Back
                            </button>

                            {/* Test Connection Button */}
                            <button
                                onClick={() => testConnectionMutation.mutate()}
                                disabled={testConnectionMutation.isPending || !Object.keys(credentials).length}
                                className="px-6 h-12 rounded-xl text-sm font-semibold bg-blue-500/10 text-link hover:bg-blue-500/20 transition-all border border-blue-500/20 disabled:opacity-50"
                            >
                                {testConnectionMutation.isPending ? "Testing..." : "Test Connection"}
                            </button>

                            <button
                                onClick={handleSubmitCredentials}
                                disabled={submitCredsMutation.isPending}
                                className="flex-1 h-12 bg-primary text-primary-foreground rounded-xl font-semibold hover:bg-primary/90 transition-all shadow-lg shadow-primary/20 disabled:opacity-70 flex items-center justify-center gap-2"
                            >
                                {submitCredsMutation.isPending ? "Securing Keys..." : "Save & Verify"}
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                </motion.div>
            );
        }

        if (step === "permissions" && selectedBroker) {
            return (
                <motion.div
                    key="permissions"
                    initial={reduceMotion ? false : { opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={reduceMotion ? undefined : { opacity: 0, x: -20 }}
                    className="space-y-8"
                >
                    <div className="text-center space-y-2">
                        <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4">
                            <RefreshCw className="w-8 h-8 text-link" />
                        </div>
                        <h2 className="text-xl font-bold">Verifying Connection</h2>
                        <p className="text-sm text-muted-foreground max-w-xs mx-auto">
                            We're checking your API keys and verifying permissions for <b>{environment.toUpperCase()}</b> trading.
                        </p>
                    </div>

                    <div className="bg-muted/20 border border-border/40 rounded-xl p-5 space-y-3">
                        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-2">Required Permissions</h3>
                        {selectedBroker.required_permissions.map((perm: string) => (
                            <div key={perm} className="flex items-center gap-3">
                                <div className="w-6 h-6 rounded-full bg-green-500/10 flex items-center justify-center shrink-0">
                                    <Check className="w-3.5 h-3.5 text-gain" />
                                </div>
                                <span className="font-medium text-sm">{perm}</span>
                            </div>
                        ))}
                    </div>

                    <button
                        onClick={() => validateMutation.mutate()}
                        disabled={validateMutation.isPending}
                        className="w-full h-12 bg-primary text-primary-foreground rounded-xl font-semibold hover:bg-primary/90 transition-all shadow-lg shadow-primary/20 disabled:opacity-70 flex items-center justify-center gap-2"
                    >
                        {validateMutation.isPending ? (
                            <>
                                <RefreshCw className="w-5 h-5 animate-spin" /> Verifying...
                            </>
                        ) : "Confirm & Connect"}
                    </button>
                </motion.div>
            );
        }

        if (step === "success") {
            return (
                <motion.div
                    key="success"
                    initial={reduceMotion ? false : { opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="text-center py-8 space-y-6"
                >
                    <div className="w-24 h-24 bg-green-500 rounded-full flex items-center justify-center mx-auto shadow-2xl shadow-green-500/30">
                        <CheckCircle2 className="w-12 h-12 text-foreground" />
                    </div>

                    <div>
                        <h2 className="text-2xl font-bold">Account saved</h2>
                        <p className="text-muted-foreground mt-2 max-w-sm mx-auto">
                            Your <b>{selectedBroker?.name}</b> account was saved. Check its connection, environment and trading permissions before deployment.
                        </p>
                    </div>

                    <div className="pt-4">
                        <button
                            onClick={resetFlow}
                            className="bg-card hover:bg-accent border border-border text-foreground px-8 py-3 rounded-xl font-medium transition-all"
                        >
                            Return to brokers
                        </button>
                    </div>
                </motion.div>
            );
        }

        return null; // Fallback
    };

    return (
        <div className="min-h-[80vh] flex flex-col items-center justify-center p-6">
            {overlays}
            <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="w-full max-w-2xl"
            >
                {/* Header / Back */}
                <div className="mb-8">
                    <button
                        onClick={resetFlow}
                        className="mb-6 flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
                    >
                        <X className="w-4 h-4" /> Cancel Connection
                    </button>

                    <h1 className="text-3xl font-extrabold tracking-tight mb-2">Connect Broker</h1>
                    <div className="flex items-center gap-2 text-muted-foreground">
                        <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${step === 'selection' ? 'bg-primary/20 text-link' : 'bg-muted'}`}>Step 1: Select</span>
                        <ChevronRight className="w-3 h-3" />
                        <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${step === 'input' ? 'bg-primary/20 text-link' : 'bg-muted'}`}>Step 2: Authenticate</span>
                        <ChevronRight className="w-3 h-3" />
                        <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${step === 'permissions' ? 'bg-primary/20 text-link' : 'bg-muted'}`}>Step 3: Verify</span>
                    </div>
                </div>

                <div className="bg-card border border-border/50 rounded-2xl shadow-xl overflow-hidden relative">
                    <div className="h-1 bg-muted w-full absolute top-0 left-0">
                        <motion.div
                            className="h-full bg-gradient-to-r from-primary to-blue-500"
                            initial={reduceMotion ? false : { width: "25%" }}
                            animate={{ width: step === 'selection' ? "33%" : step === 'input' ? "66%" : step === 'permissions' ? "90%" : "100%" }}
                        />
                    </div>

                    <div className="p-8">
                        <AnimatePresence mode="wait">
                            {renderStepContent()}
                        </AnimatePresence>
                    </div>
                </div>
            </motion.div>
        </div>
    );
}
