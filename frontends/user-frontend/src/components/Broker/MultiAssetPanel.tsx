import { BrokerEvidence, TransferEvents } from "./BrokerEvidence";
import { canApprove } from "@/lib/transferReview";
import { ask, notify } from "@/components/UI/feedback";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  RefreshCw,
  ShieldCheck,
  Layers,
  Route,
  ListChecks,
} from "lucide-react";
import { api, ReasonedApiError } from "../../api/client";
import {
  autoRoutingEnabled,
  ROUTING_LISTS,
  routingChanges,
  automationSummary,
  familyRows,
  instrumentBadges,
  permissionRows,
  reasonView,
  routeRequirement,
  stripSecrets,
  topologyLabel,
  transferStage,
  validateRoutingPolicy,
  TRANSFER_FLOW,
  type ReasonView,
  type Tone,
} from "../../utils/multiAssetView.ts";

const TONE: Record<Tone, string> = {
  ok: "text-gain bg-green-500/10 border-green-500/20",
  warn: "text-caution bg-yellow-500/10 border-yellow-500/20",
  blocked: "text-loss bg-red-500/10 border-red-500/20",
  neutral: "text-muted-foreground bg-muted/40 border-border/50",
};

function Badge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span
      className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${TONE[tone]}`}
    >
      {children}
    </span>
  );
}

/** Human copy plus the machine reason code (never a generic "something went wrong"). */
function Reason({ reason }: { reason: ReasonView }) {
  if (!reason.code) return null;
  return (
    <span className="text-xs text-muted-foreground">
      {reason.text}{" "}
      <code className="ml-1 text-xs break-all">{reason.code}</code>
    </span>
  );
}

function errorReason(err: unknown): ReasonView {
  if (err instanceof ReasonedApiError)
    return reasonView(err.reasonCode || err.message);
  return reasonView("REQUEST_FAILED");
}

const POLICY_FIELDS: { key: string; label: string }[] = [
  { key: "min_free_margin", label: "Minimum free margin" },
  { key: "min_funding_balance", label: "Source reserve (funding wallet)" },
  { key: "min_derivatives_reserve", label: "Source reserve (trading wallet)" },
  { key: "max_transfer_amount", label: "Maximum transfer amount" },
  { key: "max_transfer_pct", label: "Maximum transfer share of source (0-1]" },
  { key: "max_destination_balance", label: "Destination cap" },
  {
    key: "manual_approval_threshold",
    label: "Approval threshold (automated moves above it need you)",
  },
  { key: "daily_transfer_limit", label: "Daily transfer limit" },
];

export default function MultiAssetPanel({ accountId }: { accountId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const status = useQuery({
    queryKey: ["broker-market-status", accountId],
    enabled: open,
    retry: false,
    queryFn: () =>
      api
        .getMarketStatus(accountId, { instruments_family: "FX" })
        .then(stripSecrets),
  });
  const settings = useQuery({
    queryKey: ["broker-transfer-settings", accountId],
    enabled: open,
    retry: false,
    queryFn: () => api.getTransferSettings(accountId).then(stripSecrets),
  });
  const transfers = useQuery({
    queryKey: ["broker-transfers", accountId],
    enabled: open,
    retry: false,
    queryFn: () => api.listInternalTransfers(accountId).then(stripSecrets),
  });
  const capabilities = useQuery({
    queryKey: ["transfer-capabilities", accountId],
    enabled: open,
    retry: false,
    queryFn: () => api.getTransferCapabilities(accountId),
  });
  const [walletAsset, setWalletAsset] = useState("USDT");
  const wallets = useQuery({
    queryKey: ["wallets", accountId, walletAsset],
    enabled: open,
    retry: false,
    queryFn: () => api.getWallets(accountId, walletAsset),
  });
  const refresh = async () => {
    await Promise.all(
      [
        "broker-transfers",
        "wallets",
        "transfer-capabilities",
        "transfer-events",
      ].map((key) => qc.invalidateQueries({ queryKey: [key, accountId] })),
    );
  };
  const reconcile = useMutation({
    mutationFn: () => api.reconcileTransfers(accountId),
    onSuccess: refresh,
  });
  const sync = useMutation({
    mutationFn: () => api.syncInstruments(accountId),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["broker-market-status", accountId] }),
  });

  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [authorize, setAuthorize] = useState(false);
  const [planInput, setPlanInput] = useState({
    asset: "USDT",
    amount: "",
    source_wallet: "",
    destination_wallet: "",
  });
  const plan = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api.planCapitalTransfer(accountId, body),
  });
  const saveSettings = useMutation({
    mutationFn: (values: Record<string, unknown>) =>
      api.updateTransferSettings(accountId, values),
    onSuccess: () => {
      plan.reset();
      void refresh();
      setAuthorize(false);
      setDraft({});
      return qc.invalidateQueries({
        queryKey: ["broker-transfer-settings", accountId],
      });
    },
  });

  const execute = useMutation({
    // the user's explicit approval: THIS plan instance is the idempotency key, so repeated clicks on the same
    // displayed plan can never submit a second transfer (a later, fresh plan is a new intent)
    mutationFn: (p: import("@/api/contracts").BrokerReads["plan"]) => {
      if (!p.route) throw new Error("Missing transfer route");
      return api.createInternalTransfer(accountId, {
        asset: p.asset,
        amount: p.amount,
        source_wallet: p.route.source_wallet,
        destination_wallet: p.route.destination_wallet,
        idempotency_key: `${p.plan_id}-${p.observed_at_ms}`,
      });
    },
    onSuccess: refresh,
  });

  const approve = async () => {
    const p = plan.data;
    if (!p?.route) return;
    if (
      !(await ask(
        `Move ${p.amount} ${p.asset} from ${p.route.source_wallet} to ${p.route.destination_wallet} on ${p.broker} · ${p.environment} · account ending ${accountId.slice(-6)}? This can change available margin.`,
        "Approve transfer",
      ))
    )
      return;
    if (!canApprove(p, accountId, capabilities.data?.environment, Date.now())) {
      notify(
        "The plan expired or no longer matches this account. Request another dry run.",
      );
      plan.reset();
      return;
    }
    execute.mutate(p);
  };
  const s = status.data;
  const cfg = settings.data || {};
  const pendingPolicy = routingChanges(draft, authorize);
  const changes = Object.entries(pendingPolicy).map(
    ([key, value]) =>
      key.split("_").join(" ") +
      " = " +
      (Array.isArray(value)
        ? value.join(", ") || "none permitted"
        : String(value)),
  );
  const policyErrors = validateRoutingPolicy(pendingPolicy);
  const topo = s ? topologyLabel(s.topology) : null;
  const planResult = plan.data ? routeRequirement(plan.data) : null;

  return (
    <div className="w-full mt-4 border-t border-border/50 pt-3">
      <button
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="text-sm font-semibold flex items-center gap-2 hover:text-link"
      >
        <Layers className="w-4 h-4" /> Markets, permissions &amp; capital
        routing {open ? "▾" : "▸"}
      </button>
      {open && (
        <div className="mt-3 grid gap-4 md:grid-cols-2 text-sm">
          <BrokerEvidence accountId={accountId} />
          {status.isError && <Reason reason={errorReason(status.error)} />}

          {/* 21.1 markets this account can actually automate (backend capability state) */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <h4 className="font-semibold">Markets</h4>
              <button
                onClick={() => sync.mutate()}
                disabled={sync.isPending}
                className="text-xs flex items-center gap-1 text-muted-foreground hover:text-link"
              >
                <RefreshCw
                  className={`w-3 h-3 ${sync.isPending ? "animate-spin" : ""}`}
                />{" "}
                Sync instruments
              </button>
            </div>
            {sync.isError && <p role="alert">Instrument sync failed. Retry when connected.</p>}
            {sync.isSuccess && sync.data?.status !== "THROTTLED" && <p role="status">Sync request returned. Check market availability below.</p>}
            {sync.data?.status === "THROTTLED" && (
              <Reason reason={reasonView(sync.data.reason)} />
            )}
            {s &&
              familyRows(s).map((f) => (
                <div key={f.family} className="flex flex-col py-1">
                  <div className="flex items-center gap-2">
                    <span className="w-24">{f.label}</span>
                    <Badge tone={f.tone}>
                      {f.availability === "AVAILABLE"
                        ? "Available"
                        : "Unavailable"}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {f.marketsAvailable} listed · {f.apiTradable} API-tradable
                    </span>
                  </div>
                  <Reason reason={f.reason} />
                </div>
              ))}
          </section>

          {/* 21.2 permission health: states only, never a key / secret / token */}
          <section>
            <h4 className="font-semibold mb-2 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" /> Permission health
            </h4>
            {s &&
              permissionRows(s.permission_health).map((p) => (
                <div
                  key={p.permission}
                  className="flex items-center gap-2 py-0.5"
                >
                  <span className="w-32">{p.label}</span>
                  <Badge tone={p.tone}>{p.state}</Badge>
                </div>
              ))}
          </section>

          {/* 21.3 topology + logical vs physical routing */}
          <section>
            <h4 className="font-semibold mb-2 flex items-center gap-2">
              <Route className="w-4 h-4" /> Account topology
            </h4>
            {topo && (
              <>
                <Badge tone={topo.tone}>{topo.label}</Badge>{" "}
                <Reason reason={topo.reason} />
              </>
            )}
            {s?.topology?.logical_allocation && (
              <p className="text-xs text-muted-foreground mt-1">
                {s.topology.logical_allocation}
              </p>
            )}
            {(s?.topology?.routes || []).map((r) => (
              <div
                key={`${r.from}-${r.to}`}
                className="text-xs flex flex-wrap items-center gap-2 mt-1"
              >
                <span className="font-mono">
                  {r.from} → {r.to}
                </span>
                <Badge tone={r.available ? "ok" : "blocked"}>
                  {r.available ? "route available" : "unavailable"}
                </Badge>
                {!r.available && <Reason reason={reasonView(r.reason_code)} />}
                <span className="text-muted-foreground">
                  fee:{" "}
                  {r.fee === null || r.fee === undefined
                    ? "not published"
                    : r.fee}
                </span>
              </div>
            ))}
          </section>

          {/* 21.4 / 21.5 independent toggles + supported routing policy only */}
          <section>
            <h4 className="font-semibold mb-2">Automation</h4>
            <p className="text-xs">
              <b>Auto Trading</b> is controlled per bot (My Bots) and never
              enables capital movement.
            </p>
            {settings.isError ? (
              <p role="alert">Transfer policy unavailable</p>
            ) : settings.isPending ? (
              <p>Checking policy…</p>
            ) : (
              <>
                <p className="text-xs mt-1">
                  <b>Auto Capital Routing</b>:{" "}
                  <Badge tone={autoRoutingEnabled(cfg) ? "ok" : "neutral"}>
                    {autoRoutingEnabled(cfg) ? "ON" : "OFF"}
                  </Badge>
                  {cfg.emergency_disabled && (
                    <Badge tone="blocked">emergency disabled</Badge>
                  )}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {automationSummary(true, cfg)}
                </p>
                <div className="grid grid-cols-2 gap-2 mt-2">
                  {POLICY_FIELDS.map((f) => (
                    <label
                      key={f.key}
                      className="text-xs flex flex-col gap-0.5"
                    >
                      {f.label}
                      <input
                        className="min-w-0 w-full bg-muted/40 rounded px-2 py-1"
                        disabled={saveSettings.isPending}
                        inputMode="decimal"
                        value={String(draft[f.key] ?? cfg[f.key] ?? "")}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            [f.key]: e.target.value,
                          })
                        }
                      />
                      {policyErrors[f.key] && (
                        <span className="text-loss">{policyErrors[f.key]}</span>
                      )}
                    </label>
                  ))}
                </div>
                <div className="space-y-2 mt-3 text-xs">
                  <p>
                    Separate entries with commas. Enter routes as
                    SOURCE-&gt;DESTINATION. Clearing a list blocks all entries
                    in that list. Discard edits to retain the saved policy.
                  </p>
                  {Object.entries(ROUTING_LISTS).map(([key, title]) => {
                    const list = cfg[key];
                    return (
                      <label key={key} className="block">
                        {title}
                        <input
                          disabled={saveSettings.isPending}
                          className="block w-full min-w-0 rounded bg-muted/40 p-2"
                          placeholder={
                            Array.isArray(list)
                              ? "None permitted"
                              : "No additional restriction"
                          }
                          value={String(
                            draft[key] ??
                              (Array.isArray(list) ? list.join(", ") : ""),
                          )}
                          onChange={(event) =>
                            setDraft({ ...draft, [key]: event.target.value })
                          }
                        />
                        {policyErrors[key] && (
                          <span role="alert" className="text-loss">
                            {policyErrors[key]}
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-3 mt-2 text-xs">
                  <label className="flex items-center gap-1">
                    <input
                      disabled={saveSettings.isPending}
                      type="checkbox"
                      checked={
                        draft.mode === undefined
                          ? cfg.mode === "AUTOMATED_INTERNAL_REALLOCATION" &&
                            !!cfg.auto_rebalance_enabled
                          : authorize
                      }
                      onChange={(e) => {
                        setAuthorize(e.target.checked);
                        setDraft({
                          ...draft,
                          mode: e.target.checked
                            ? "AUTOMATED_INTERNAL_REALLOCATION"
                            : "MANUAL_TRANSFER",
                          auto_rebalance_enabled: e.target.checked,
                        });
                      }}
                    />{" "}
                    I authorize automatic internal reallocation (same account
                    only, never a withdrawal)
                  </label>
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      disabled={saveSettings.isPending}
                      checked={Boolean(
                        draft.emergency_disabled ?? cfg.emergency_disabled,
                      )}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          emergency_disabled: e.target.checked,
                        })
                      }
                    />{" "}
                    Emergency disable
                  </label>
                  <button
                    disabled={
                      !changes.length ||
                      settings.isFetching ||
                      Object.keys(policyErrors).length > 0 ||
                      saveSettings.isPending
                    }
                    onClick={async () => {
                      if (
                        await ask(
                          "Apply this capital routing policy to account ending " +
                            accountId.slice(-6) +
                            "? Automated reallocation can move funds between wallets. " +
                            changes.join(" · "),
                          "Apply policy",
                        )
                      ) {
                        plan.reset();
                        saveSettings.mutate(pendingPolicy);
                      }
                    }}
                    className="px-3 py-1 rounded bg-primary text-primary-foreground disabled:opacity-50"
                  >
                    Save policy
                  </button>
                  {changes.length > 0 && (
                    <button
                      className="underline"
                      disabled={saveSettings.isPending}
                      onClick={() => {
                        setDraft({});
                        setAuthorize(false);
                        saveSettings.reset();
                      }}
                    >
                      Discard edits
                    </button>
                  )}
                  {saveSettings.isSuccess && !changes.length && (
                    <span role="status">Policy saved</span>
                  )}
                  {saveSettings.isError && (
                    <Reason reason={errorReason(saveSettings.error)} />
                  )}
                </div>
              </>
            )}
          </section>

          {/* 21.6 plan -> approval -> execute intent -> broker submit -> confirm/reconcile */}
          <section>
            <h4 className="font-semibold mb-2">
              Internal transfer (plan first)
            </h4>
            <p>
              {capabilities.isPending
                ? "Checking permissions…"
                : capabilities.isError
                  ? "Permissions unavailable"
                  : capabilities.data.internal_transfer.usable
                    ? "Internal transfers permitted"
                    : "Internal transfers restricted"}{" "}
              · {capabilities.data?.environment ?? "Environment unknown"}
            </p>
            <button
              type="button"
              className="underline text-link my-2"
              disabled={
                wallets.isFetching ||
                !planInput.asset.trim() ||
                planInput.asset.includes(",")
              }
              onClick={() => {
                const next = planInput.asset.trim().toUpperCase();
                if (next === walletAsset) void wallets.refetch();
                else setWalletAsset(next);
              }}
            >
              Check wallet balances for{" "}
              {planInput.asset.trim().toUpperCase() || "selected asset"}
            </button>
            {wallets.isPending && (
              <p role="status">Checking wallet balances…</p>
            )}
            {wallets.isError ? (
              <p>Wallet balances unavailable</p>
            ) : (
              wallets.data?.wallets.map((w) => (
                <p key={w.native_type}>
                  {w.native_type} · transferable{" "}
                  {w.balances[walletAsset]?.transferable ?? "—"} {walletAsset}
                </p>
              ))
            )}
            {wallets.data?.reason_code && (
              <Reason reason={reasonView(wallets.data.reason_code)} />
            )}
            <div className="grid grid-cols-2 gap-2 text-xs">
              {(
                [
                  "asset",
                  "amount",
                  "source_wallet",
                  "destination_wallet",
                ] as const
              ).map((k) => (
                <input
                  aria-label={k.replace(/_/g, " ")}
                  disabled={plan.isPending || execute.isPending}
                  key={k}
                  placeholder={k}
                  className="min-w-0 w-full bg-muted/40 rounded px-2 py-1"
                  value={planInput[k]}
                  onChange={(e) => {
                    plan.reset();
                    execute.reset();
                    setPlanInput({ ...planInput, [k]: e.target.value });
                  }}
                />
              ))}
            </div>
            <button
              disabled={plan.isPending || execute.isPending}
              onClick={() => {
                execute.reset();
                plan.mutate(planInput);
              }}
              className="mt-2 px-3 py-1 rounded border text-xs"
            >
              Plan (dry run)
            </button>
            {plan.isError && <Reason reason={errorReason(plan.error)} />}
            {planResult && plan.data && (
              <div className="mt-2 text-xs space-y-1">
                <div>
                  {planResult.text} <Reason reason={planResult.reason} />
                </div>
                {(plan.data.reason_codes || []).map((c: string) => (
                  <div key={c}>
                    <Reason reason={reasonView(c)} />
                  </div>
                ))}
                <div className="text-muted-foreground">
                  Plan valid until{" "}
                  {new Date(plan.data.valid_until_ms).toLocaleTimeString()} ·{" "}
                  {plan.data.environment} · {plan.data.amount} {plan.data.asset}
                </div>
                {planResult.requirement === "PHYSICAL_INTERNAL_TRANSFER" && (
                  <button
                    onClick={approve}
                    disabled={
                      execute.isPending ||
                      execute.isSuccess ||
                      execute.isError ||
                      capabilities.isError ||
                      capabilities.data?.internal_transfer.usable !== true
                    }
                    className="px-3 py-1 rounded bg-primary text-primary-foreground"
                  >
                    Approve &amp; execute
                  </button>
                )}
                {execute.isError && (
                  <p role="alert">
                    Transfer unconfirmed. Reconcile before trying again.{" "}
                    <Reason reason={errorReason(execute.error)} />
                  </p>
                )}
                {execute.isSuccess && (
                  <p role="status">
                    {transferStage(execute.data).text} · {execute.data.status}
                  </p>
                )}
              </div>
            )}
            <div className="flex gap-1 mt-2 text-[10px] text-muted-foreground">
              {TRANSFER_FLOW.join(" → ")}
            </div>
            <button
              disabled={reconcile.isPending}
              className="underline"
              onClick={() => reconcile.mutate()}
            >
              Reconcile transfers
            </button>
            {(reconcile.isError || transfers.isError) && (
              <p role="alert">Transfer history could not be verified.</p>
            )}
            {reconcile.isSuccess && (
              <p role="status">
                Reconciliation returned. Review each transfer status.
              </p>
            )}
            {(transfers.data?.transfers || []).slice(0, 5).map((t) => {
              const st = transferStage(t);
              return (
                <div
                  key={t.id}
                  className="text-xs flex flex-wrap items-center gap-2 mt-1"
                >
                  <span className="font-mono">
                    {t.amount} {t.asset} {t.source_wallet}→
                    {t.destination_wallet}
                  </span>
                  <Badge
                    tone={
                      st.confirmed
                        ? "ok"
                        : t.status === "BLOCKED" || t.status === "FAILED"
                          ? "blocked"
                          : "warn"
                    }
                  >
                    {t.status}
                  </Badge>
                  <span className="text-muted-foreground">{st.text}</span>
                  <TransferEvents accountId={accountId} id={t.id} />
                  {t.failure_reason && (
                    <Reason reason={reasonView(t.failure_reason)} />
                  )}
                </div>
              );
            })}
          </section>

          {/* 21.8 market availability is not research, certification or execution authority */}
          <section className="md:col-span-2">
            <h4 className="font-semibold mb-2 flex items-center gap-2">
              <ListChecks className="w-4 h-4" /> FX instruments
            </h4>
            {(s?.instruments || []).slice(0, 12).map((i) => (
              <div
                key={i.venue_symbol}
                className="flex flex-wrap items-center gap-2 py-0.5 text-xs"
              >
                <span className="font-mono w-40 truncate">
                  {i.venue_symbol}
                </span>
                {instrumentBadges(i.readiness).map((b) => (
                  <span key={b.key} title={b.reason.code || ""}>
                    <Badge tone={b.tone}>
                      {b.label}: {b.value}
                    </Badge>
                  </span>
                ))}
              </div>
            ))}
            {s && !(s.instruments || []).length && (
              <span className="text-xs text-muted-foreground">
                No FX instruments listed for this account.
              </span>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
