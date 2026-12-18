import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useReducedMotion, motion } from "framer-motion";
import {
  AlertTriangle,
  BarChart3,
  Clock3,
  RadioTower,
  ShieldCheck,
  Sparkles,
  Trophy,
} from "lucide-react";
import {
  getActiveSignals,
  addFavoriteSignalSymbol,
  getSignalDetail,
  getSignals,
  markSignalNotificationRead,
  getSignalHistory,
  getSignalNotifications,
  getSignalPerformance,
  getSignalPreferences,
  hideSignalSymbol,
  removeFavoriteSignalSymbol,
  unhideSignalSymbol,
  updateSignalPreferences,
  type TradingSignal,
  type SignalPreferences,
} from "@/api/signals";
import { SignalCard } from "@/components/Signals/SignalCard";
import { SignalDetailsModal } from "@/components/Signals/SignalDetailsModal";
import {
  SignalFilters,
  type SignalFilterState,
} from "@/components/Signals/SignalFilters";
import { SignalPreferencesPanel } from "@/components/Signals/SignalPreferencesPanel";

const DISCLAIMER =
  "Signals are for educational and informational purposes only. Trading involves risk. Past performance does not guarantee future results.";

type SignalTab = "all" | "active" | "history" | "expired";
const pageSize = 24;
const activeStatuses = new Set(["PENDING_ENTRY", "ACTIVE"]);

function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-3xl border border-dashed border-border bg-secondary p-10 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">
        <RadioTower className="h-6 w-6" />
      </div>
      <h3 className="mt-4 text-lg font-semibold text-foreground">{title}</h3>
      <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">
        {description}
      </p>
    </div>
  );
}

function LoadingGrid() {
  return (
    <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
      {[0, 1, 2, 3, 4, 5].map((item) => (
        <div
          key={item}
          className="h-56 animate-pulse rounded-2xl border border-border bg-secondary"
        />
      ))}
    </div>
  );
}

function StatCard({
  label,
  value,
  helper,
  Icon,
}: {
  label: string;
  value: string | number;
  helper: string;
  Icon: typeof BarChart3;
}) {
  return (
    <div className="rounded-2xl border border-border bg-secondary/80 p-5 shadow-xl shadow-black/10">
      <div className="flex items-center justify-between">
        <div className="text-sm text-muted-foreground">{label}</div>
        <div className="rounded-xl border border-cyan-300/20 bg-cyan-300/10 p-2 text-link">
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <div className="mt-3 text-3xl font-bold text-foreground">{value}</div>
      <div className="mt-1 text-xs text-muted-foreground">{helper}</div>
    </div>
  );
}

function renderSignals(
  signals: TradingSignal[],
  loading: boolean,

  emptyTitle: string,
  emptyDescription: string,
  onViewDetails: (signalId: string) => void,
  preferences?: SignalPreferences,
  onToggleFavorite?: (symbol: string, isFavorite: boolean) => void,
  onHideSymbol?: (symbol: string) => void,
) {
  if (loading) return <LoadingGrid />;

  if (!signals.length)
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  return (
    <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
      {signals.map((signal) => (
        <SignalCard
          key={signal.id}
          signal={signal}
          onViewDetails={onViewDetails}
          isFavorite={Boolean(
            preferences?.favorite_symbols.includes(signal.symbol),
          )}
          isHidden={Boolean(
            preferences?.hidden_symbols.includes(signal.symbol),
          )}
          onToggleFavorite={onToggleFavorite}
          onHideSymbol={onHideSymbol}
        />
      ))}
    </div>
  );
}

export default function Signals() {
  const reduceMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState<SignalTab>("active");
  const [selectedSignalId, setSelectedSignalId] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const preferences = useQuery({
    queryKey: ["signals", "preferences"],
    queryFn: getSignalPreferences,
  });

  const defaultMinConfidence = preferences.data?.minimum_confidence ?? 70;
  const [page, setPage] = useState(0);
  const [overrides, setOverrides] = useState<SignalFilterState | null>(null);
  const filters: SignalFilterState = overrides ?? {
    search: "",
    side: "",
    timeframe: "",
    status: "",
    minConfidence: defaultMinConfidence,
    sort: "newest",
    favoritesOnly: false,
    majorsOnly: preferences.data?.majors_only ?? false,
    includeHidden: false,
  };

  const effectiveFilters = {
    search: filters.search || undefined,
    side: filters.side || undefined,
    timeframe: filters.timeframe || undefined,
    min_confidence: overrides?.minConfidence,
    sort: filters.sort,
    favorites_only: filters.favoritesOnly ? 1 : undefined,
    majors_only: overrides ? (filters.majorsOnly ? 1 : 0) : undefined,
    include_hidden: filters.includeHidden ? 1 : undefined,
  };

  const params = {
    ...effectiveFilters,
    asset_class: "crypto",
    status: filters.status || undefined,
    offset: page * pageSize,
    limit: pageSize,
  };
  const list = useQuery({
    queryKey: ["signals", "list", activeTab, params],
    queryFn: () =>
      activeTab === "all"
        ? getSignals(params)
        : activeTab === "active"
          ? getActiveSignals(params)
          : getSignalHistory(params),
    refetchInterval: activeTab === "active" ? 60000 : false,
  });
  const read = useMutation({
    mutationFn: markSignalNotificationRead,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["signals", "notifications"] }),
  });
  const performance = useQuery({
    queryKey: ["signals", "performance"],
    queryFn: () => getSignalPerformance({ asset_class: "crypto" }),
  });

  const signalDetail = useQuery({
    queryKey: ["signals", "detail", selectedSignalId],
    queryFn: () => getSignalDetail(selectedSignalId as string),
    enabled: Boolean(selectedSignalId),
  });

  const notifications = useQuery({
    queryKey: ["signals", "notifications"],
    queryFn: () => getSignalNotifications({ limit: 5 }),
  });

  const [failed, setFailed] = useState(false);
  const actions = {
    onMutate: () => setFailed(false),
    onError: () => setFailed(true),
    onSuccess: async (updated: SignalPreferences) => {
      queryClient.setQueryData(["signals", "preferences"], updated);
      setPage(0);
      await queryClient.invalidateQueries({ queryKey: ["signals", "list"] });
    },
  };
  const updatePreferencesMutation = useMutation({
    mutationFn: updateSignalPreferences,
    ...actions,
  });
  const addFavoriteMutation = useMutation({
    mutationFn: addFavoriteSignalSymbol,
    ...actions,
  });
  const removeFavoriteMutation = useMutation({
    mutationFn: removeFavoriteSignalSymbol,
    ...actions,
  });
  const hideSymbolMutation = useMutation({
    mutationFn: hideSignalSymbol,
    ...actions,
  });
  const unhideSymbolMutation = useMutation({
    mutationFn: unhideSignalSymbol,
    ...actions,
  });
  const saving = [
    updatePreferencesMutation,
    addFavoriteMutation,
    removeFavoriteMutation,
    hideSymbolMutation,
    unhideSymbolMutation,
  ].some((m) => m.isPending);
  const canEdit = preferences.isSuccess && !saving;
  const handleToggleFavorite = (symbol: string, isFavorite: boolean) => {
    if (isFavorite) removeFavoriteMutation.mutate(symbol);
    else addFavoriteMutation.mutate(symbol);
  };

  const changeTab = (tab: SignalTab) => {
    setActiveTab(tab);
    setPage(0);
    setOverrides({ ...filters, status: tab === "expired" ? "EXPIRED" : "" });
  };
  const changeFilters = (next: SignalFilterState) => {
    setPage(0);
    if (next.status !== filters.status) {
      setActiveTab(
        next.status === "EXPIRED"
          ? "expired"
          : !next.status
            ? "all"
            : activeStatuses.has(next.status)
              ? "active"
              : "history",
      );
    }
    setOverrides(next);
  };
  const resetFilters = () => {
    setPage(0);
    setOverrides(null);
    setActiveTab("active");
  };
  const perf = performance.data;
  const winRateLabel =
    perf?.win_rate === null || perf?.win_rate === undefined
      ? "--"
      : `${perf.win_rate}%`;
  const performanceMessage =
    perf?.message ||
    "Performance data will appear after enough completed signals.";

  const tabs: { id: SignalTab; label: string }[] = [
    { id: "all", label: "All signals" },
    { id: "active", label: "Active" },
    { id: "history", label: "History" },
    { id: "expired", label: "Expired" },
  ];
  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45 }}
      className="mx-auto max-w-[1600px] space-y-8"
    >
      <section className="relative overflow-hidden rounded-3xl border border-border bg-secondary p-6 shadow-2xl shadow-black/20 md:p-8">
        <div className="absolute -right-20 -top-24 h-64 w-64 rounded-full bg-cyan-400/10 blur-3xl" />
        <div className="absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-emerald-400/10 blur-3xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-300/20 bg-cyan-300/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-link">
              <Sparkles className="h-3.5 w-3.5" />
              Manual crypto ideas
            </div>
            <h1 className="mt-4 text-4xl font-black tracking-tight text-foreground md:text-5xl">
              Crypto Signals
            </h1>
            <p className="mt-3 max-w-3xl text-muted-foreground">
              Published crypto trade setups with entry, stop loss, take profit,
              and a clear latest-entry window.
            </p>
          </div>
          <div className="rounded-2xl border border-amber-300/20 bg-amber-300/10 p-4 text-sm leading-6 text-caution lg:max-w-xl">
            <div className="flex gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0" />
              <p>{DISCLAIMER}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active Signals"
          value={perf?.active_signals ?? "--"}
          helper="Published crypto signals still in play"
          Icon={RadioTower}
        />
        <StatCard
          label="Completed Signals"
          value={perf?.completed_signals ?? "--"}
          helper="Closed, invalidated, cancelled, or expired"
          Icon={ShieldCheck}
        />
        <StatCard
          label="TP2/TP3 Win Rate"
          value={winRateLabel}
          helper="TP1 is partial progress only"
          Icon={Trophy}
        />
        <StatCard
          label="Expired Signals"
          value={perf?.expired_signals ?? "--"}
          helper={
            performance.isError
              ? "Statistics unavailable"
              : performance.isLoading
                ? "Loading statistics…"
                : performanceMessage
          }
          Icon={Clock3}
        />
      </section>

      {performance.isError && (
        <button
          className="text-link underline"
          onClick={() => performance.refetch()}
        >
          Retry signal statistics
        </button>
      )}
      <SignalFilters
        filters={filters}
        onChange={changeFilters}
        onReset={resetFilters}
      />

      {failed && (
        <p role="alert" className="text-loss">
          Could not save your signal preferences. Please try again.
        </p>
      )}
      {preferences.isError ? (
        <button
          className="text-link underline"
          onClick={() => preferences.refetch()}
        >
          Signal preferences unavailable. Retry
        </button>
      ) : (
        <SignalPreferencesPanel
          preferences={preferences.data}
          isSaving={saving}
          onUpdate={(updates) =>
            updatePreferencesMutation.mutate(updates, {
              onSuccess: (updated) => {
                setOverrides(
                  (prev) =>
                    prev && {
                      ...prev,
                      minConfidence:
                        updates.minimum_confidence !== undefined
                          ? updated.minimum_confidence
                          : prev.minConfidence,
                      majorsOnly:
                        updates.majors_only !== undefined
                          ? updated.majors_only
                          : prev.majorsOnly,
                    },
                );
              },
            })
          }
          onRemoveFavorite={(symbol) => removeFavoriteMutation.mutate(symbol)}
          onUnhideSymbol={(symbol) => unhideSymbolMutation.mutate(symbol)}
        />
      )}

      <section className="rounded-3xl border border-border bg-card/80 p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Recent signal alerts
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Latest five in-app events.
            </p>
          </div>
        </div>
        {read.isError && (
          <p role="alert">Could not update this alert. Try again.</p>
        )}
        {notifications.isError ? (
          <button
            className="text-link underline"
            onClick={() => notifications.refetch()}
          >
            Alerts unavailable. Retry
          </button>
        ) : notifications.isPending ? (
          <p role="status">Checking alerts…</p>
        ) : notifications.data?.items?.length ? (
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {notifications.data.items.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-border bg-secondary p-3"
              >
                <div className="text-xs uppercase tracking-[0.18em] text-link">
                  {item.event_type.replace(/_/g, " ")}
                </div>
                <div className="mt-1 text-sm font-semibold text-foreground">
                  {item.title}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {item.message}
                </p>
                {!item.read_at && item.status.toLowerCase() !== "read" && (
                  <button
                    className="mt-2 text-sm text-link underline"
                    disabled={read.isPending}
                    onClick={() => read.mutate(item.id)}
                  >
                    Mark as read
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            No in-app signal notifications yet.
          </p>
        )}
      </section>

      <section className="rounded-3xl border border-border bg-card/80 p-2">
        <div className="flex flex-wrap gap-2">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={tab.id === activeTab}
              onClick={() => changeTab(tab.id)}
              className={`rounded-2xl px-4 py-2 text-sm font-semibold transition-all ${
                activeTab === tab.id
                  ? "bg-primary text-white shadow-lg shadow-cyan-300/20"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      <section>
        {list.isError ? (
          <button
            className="text-link underline"
            onClick={() => list.refetch()}
          >
            Signals unavailable. Retry
          </button>
        ) : (
          renderSignals(
            list.data?.items || [],
            list.isLoading,
            "No signals match your filters.",
            "New signals appear only when valid setups are found.",
            setSelectedSignalId,
            preferences.data,
            canEdit ? handleToggleFavorite : undefined,
            canEdit ? (symbol) => hideSymbolMutation.mutate(symbol) : undefined,
          )
        )}
        {(page > 0 || (list.data?.count ?? 0) > pageSize) && (
          <nav
            aria-label="Signal pages"
            className="flex items-center justify-between gap-2 py-4"
          >
            <button
              className="text-link disabled:opacity-50 p-2"
              disabled={!page}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </button>
            <span aria-live="polite">Page {page + 1}</span>
            <button
              className="text-link disabled:opacity-50 p-2"
              disabled={
                !list.isSuccess || (page + 1) * pageSize >= list.data.count
              }
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </nav>
        )}
      </section>

      <SignalDetailsModal
        isOpen={Boolean(selectedSignalId)}
        signal={signalDetail.isError ? undefined : signalDetail.data}
        onRetry={() => signalDetail.refetch()}
        isLoading={signalDetail.isLoading}
        onClose={() => setSelectedSignalId(null)}
      />
    </motion.div>
  );
}
