import { TransactionHistory } from "@/components/Portfolio/TransactionHistory";
import { RiskCheck } from "@/components/analytics/RiskCheck";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import {
  Wallet,
  TrendingUp,
  DollarSign,
  ArrowUpRight,
  ArrowDownRight,
  AlertCircle,
  Building2,
  Eye,
  EyeOff,
} from "lucide-react";
import { Link } from "react-router-dom";

// Account Card Component with Real Data
function AccountCard({
  account,
  hideBalances,
}: {
  account: import("@/api/client").BrokerAccount;
  hideBalances: boolean;
}) {
  const {
    data: summary,
    isError,
    isLoading,
  } = useQuery({
    queryKey: ["broker-capital", account.id],
    queryFn: () => api.getBrokerSummary(account.id),
    refetchInterval: 30000,
    retry: false,
  });

  const formatCurrency = (value?: number | null) => {
    if (value == null) return "—";
    if (hideBalances) return "****";
    return [
      value.toLocaleString(undefined, { maximumSignificantDigits: 12 }),
      summary?.capital?.currency,
    ]
      .filter(Boolean)
      .join(" ");
  };

  // Extract real data from API
  const capital = summary?.capital;
  const totalEquity = capital?.total_equity;
  const openPositions = capital?.position_count ?? "—";
  const marginUsed = capital?.initial_margin;

  return (
    <div className="bg-card border border-border/50 rounded-xl p-4 hover:border-primary/20 transition-colors">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 bg-card rounded-lg flex items-center justify-center">
          <Building2 className="w-6 h-6 text-muted-foreground" />
        </div>
        <div>
          <h3 className="font-bold capitalize">
            {account.label || account.broker_id}
          </h3>
          <p className="text-xs text-muted-foreground">
            {account.broker_id} · {account.environment || "Environment unknown"}
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <div className="h-4 bg-muted animate-pulse rounded w-1/2"></div>
          <div className="h-8 bg-muted animate-pulse rounded"></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="h-12 bg-muted animate-pulse rounded"></div>
            <div className="h-12 bg-muted animate-pulse rounded"></div>
          </div>
        </div>
      ) : isError || summary?.error ? (
        <div className="text-xs text-loss p-3 bg-red-500/10 rounded-lg border border-red-500/20">
          {summary?.error || "Account data unavailable"}
        </div>
      ) : (
        <div className="space-y-3">
          <div>
            <p className="text-xs text-muted-foreground">Total Equity</p>
            <p className="text-xl font-bold">{formatCurrency(totalEquity)}</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-xs text-muted-foreground">Open Positions</p>
              <p className="text-sm font-semibold">{openPositions}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Margin Used</p>
              <p className="text-sm font-semibold">
                {formatCurrency(marginUsed)}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Portfolio() {
  const [scope, setScope] = useState("");
  const [hideBalances, setHideBalances] = useState(false);

  const {
    data: portfolioData,
    refetch: retrySummary,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["portfolio-summary"],
    queryFn: api.getPortfolioSummary,

    refetchInterval: 5000,
  });

  const {
    data: transactionsData,
    isLoading: loadingHistory,
    isError: historyError,
    refetch: retryHistory,
  } = useQuery({
    queryKey: ["portfolio-transactions"],
    queryFn: api.getPortfolioTransactions,
    refetchInterval: 30000,
  });

  const {
    data: brokerData,
    isError: accountsFailed,
    isLoading: accountsLoading,
  } = useQuery({
    queryKey: ["broker-accounts"],
    queryFn: api.getBrokerAccounts,
  });

  if (hideBalances)
    return (
      <section className="cx-box">
        <h1>Portfolio</h1>
        <p>Financial details hidden</p>
        <button className="cx-action" onClick={() => setHideBalances(false)}>
          Show balances
        </button>
      </section>
    );
  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <span role="status" className="sr-only">Loading portfolio…</span>
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] text-muted-foreground">
        <AlertCircle className="w-10 h-10 mb-2 text-loss" />
        <p role="alert">Could not load portfolio balances.</p>
        <button
          onClick={() => retrySummary()}
          className="mt-4 px-4 py-2 text-sm bg-primary/10 text-link rounded-lg hover:bg-primary/20 transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  const { summary, allocation, account_details } = portfolioData || {};
  const accounts = brokerData?.accounts || [];
  const connectedAccounts = accounts.filter((a) => a.status === "connected");

  const totalBalance =
    account_details?.margin_balance ?? summary?.total_portfolio_value;
  const availableCash =
    account_details?.available_balance ??
    allocation?.find((a) => a.asset === "Cash")?.value;
  // Maintenance Margin (Minimum required)
  const maintenanceMargin = account_details?.maintenance_margin;

  const unrealizedPnL =
    account_details?.unrealized_pnl ?? summary?.total_unrealized_pnl;
  const pnlPercent =
    (account_details?.wallet_balance ?? 0) > 0
      ? summary?.total_day_pnl_percent
      : undefined;

  // Margin Ratio %
  const marginRatio =
    (totalBalance ?? 0) > 0 ? account_details?.margin_ratio_percent : undefined;

  const formatCurrency = (value?: number | null) => {
    if (value == null) return "—";
    if (hideBalances) return "****";
    return value.toLocaleString(undefined, { maximumSignificantDigits: 12 });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Wallet className="w-8 h-8 text-link" />
            Portfolio
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Account scope · {summary?.environment ?? "Environment unconfirmed"}
          </p>
        </div>
        <button
          onClick={() => setHideBalances(!hideBalances)}
          className="p-2 hover:bg-muted rounded-lg transition-colors"
          title={hideBalances ? "Show balances" : "Hide balances"}
        >
          {hideBalances ? (
            <EyeOff className="w-5 h-5" />
          ) : (
            <Eye className="w-5 h-5" />
          )}
        </button>
      </div>

      {!!portfolioData?.account_errors?.length && (
        <p role="alert" className="text-caution">
          Balances exclude {portfolioData.account_errors.length} unavailable or
          unsupported account(s).
        </p>
      )}
      {summary?.mixed_environments && (
        <div className="grid gap-3 sm:grid-cols-2">
          {Object.entries(portfolioData?.by_environment ?? {}).map(
            ([environment, read]) => (
              <section className="cx-box" key={environment}>
                <h2>{environment} equity</h2>
                <p className="break-all font-mono">
                  {formatCurrency(read.equity)}
                </p>
                <p>Available {formatCurrency(read.available)}</p>
              </section>
            ),
          )}
        </div>
      )}
      {summary?.environment ? (
        <>
          <p className="text-sm text-muted-foreground">
            {summary.environment} totals only. The service does not specify a
            settlement currency for these totals.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-card border border-border rounded-xl p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
                <Wallet className="w-4 h-4 text-link" />
                Margin Balance
              </div>
              <div className="break-words text-2xl font-semibold">
                {formatCurrency(totalBalance)}
              </div>
            </div>

            {/* Cash / Balance */}
            <div className="bg-card border border-border/50 rounded-xl p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
                <DollarSign className="w-4 h-4 text-gain" />
                Available balance
              </div>
              <div className="break-words text-2xl font-semibold">
                {formatCurrency(availableCash)}
              </div>
              <p className="text-xs text-muted-foreground mt-1">Available</p>
            </div>

            {/* Maintenance Margin / Invested */}
            <div className="bg-card border border-border/50 rounded-xl p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
                <TrendingUp className="w-4 h-4 text-caution" />
                Maintenance Margin
              </div>
              <div className="break-words text-2xl font-semibold">
                {formatCurrency(maintenanceMargin)}
              </div>
              <p className="text-xs text-muted-foreground mt-1">Required</p>
            </div>

            {/* Unrealized PnL */}
            <div
              className={`bg-card border rounded-xl p-4 ${(unrealizedPnL ?? 0) >= 0 ? "border-green-500/20" : "border-red-500/20"}`}
            >
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
                {(unrealizedPnL ?? 0) >= 0 ? (
                  <ArrowUpRight className="w-4 h-4 text-gain" />
                ) : (
                  <ArrowDownRight className="w-4 h-4 text-loss" />
                )}
                Unrealized PnL
              </div>
              <div
                className={`text-3xl font-bold ${(unrealizedPnL ?? 0) >= 0 ? "text-gain" : "text-loss"}`}
              >
                {formatCurrency(unrealizedPnL)}
              </div>
              <p
                className={`text-xs mt-1 ${(unrealizedPnL ?? 0) >= 0 ? "text-gain" : "text-loss"}`}
              >
                {pnlPercent == null ? "—" : pnlPercent.toFixed(2) + "%"} of
                wallet balance
              </p>
            </div>
          </div>

          {/* Detailed Account Information (Binance Style) */}
          <div className="bg-card border border-border/50 rounded-xl p-4">
            <h2 className="text-lg font-bold mb-4">Account</h2>

            {/* Margin Ratio Section */}
            <div className="mb-6">
              <h3 className="text-sm font-semibold text-muted-foreground mb-3">
                Margin Ratio
              </h3>
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">
                    Reported ratio
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-gain">
                      {marginRatio == null ? "—" : marginRatio.toFixed(2) + "%"}
                    </span>
                  </div>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">
                    Maintenance Margin
                  </span>
                  <span className="text-sm font-semibold">
                    {formatCurrency(maintenanceMargin)}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">
                    Margin Balance
                  </span>
                  <span className="text-sm font-semibold">
                    {formatCurrency(totalBalance)}
                  </span>
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold mb-3">Account balances</h3>
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">Balance</span>
                  <span className="text-sm font-semibold">
                    {formatCurrency(availableCash)}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">
                    Unrealized PNL
                  </span>
                  <span
                    className={`text-sm font-semibold ${(unrealizedPnL ?? 0) >= 0 ? "text-gain" : "text-loss"}`}
                  >
                    {formatCurrency(unrealizedPnL)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </>
      ) : (
        <p role="status">
          Account balances unavailable. No verified account reading.
        </p>
      )}
      {/* Per-Broker Breakdown */}
      <div>
        <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
          <Building2 className="w-5 h-5 text-link" />
          Accounts Breakdown
        </h2>

        {connectedAccounts.length > 1 && (
          <label className="flex flex-wrap gap-2 mb-4">
            Account breakdown
            <select
              className="max-w-full p-2"
              value={scope}
              onChange={(event) => setScope(event.target.value)}
            >
              <option value="">All connected accounts</option>
              {connectedAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label || a.broker_id} · {a.environment || "Unverified"} ·{" "}
                  {a.id.slice(-5)}
                </option>
              ))}
            </select>
          </label>
        )}
        {accountsFailed ? (
          <p role="alert">Account list unavailable</p>
        ) : accountsLoading ? (
          <p>Checking accounts…</p>
        ) : connectedAccounts.length === 0 ? (
          <div className="bg-card border border-dashed border-border/40 rounded-2xl p-12 text-center">
            <Building2 className="w-12 h-12 text-muted-foreground/50 mx-auto mb-4" />
            <h3 className="text-lg font-semibold mb-2">
              No Connected Accounts
            </h3>
            <p className="text-muted-foreground mb-6">
              Connect a broker to see your account breakdown
            </p>
            <Link
              to="/dashboard/brokers"
              className="inline-flex px-6 py-2.5 bg-primary text-primary-foreground rounded-lg font-semibold hover:bg-primary/90 transition-colors"
            >
              Connect Broker
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {connectedAccounts
              .filter(
                (a) =>
                  connectedAccounts.length === 1 || !scope || scope === a.id,
              )
              .map((account) => {
                return (
                  <AccountCard
                    key={account.id}
                    account={account}
                    hideBalances={hideBalances}
                  />
                );
              })}
          </div>
        )}
      </div>

      <TransactionHistory
        data={transactionsData}
        loading={loadingHistory}
        failed={historyError}
        retry={() => retryHistory()}
      />
      <RiskCheck />
    </div>
  );
}
