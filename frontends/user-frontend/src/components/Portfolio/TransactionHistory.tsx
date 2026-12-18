import type {
  PortfolioTransactionsResponse,
  PortfolioTransaction,
} from "@/api/client";

function amountLabel(tx: PortfolioTransaction) {
  const direction =
    tx.direction ??
    (tx.type === "DEPOSIT" ? "IN" : tx.type === "WITHDRAWAL" ? "OUT" : null);
  const amount = Number.isFinite(tx.amount)
    ? Math.abs(tx.amount).toLocaleString(undefined, {
        maximumSignificantDigits: 17,
      })
    : null;
  return amount === null
    ? "—"
    : direction === "IN"
      ? "+" + amount
      : direction === "OUT"
        ? "−" + amount
        : amount + " (direction unavailable)";
}

export function TransactionHistory({
  data,
  loading,
  failed,
  retry,
}: {
  data?: PortfolioTransactionsResponse;
  loading: boolean;
  failed: boolean;
  retry: () => void;
}) {
  const rows = data?.transactions ?? [];
  const partial = Object.keys(data?.errors ?? {}).length > 0;
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-bold">Transaction history</h2>
      <p className="text-sm text-muted-foreground">
        Up to 50 recent transfers across connected accounts. Internal transfers
        move funds between wallets. Times are local.
      </p>
      {loading ? (
        <p role="status">Loading transactions…</p>
      ) : failed || partial ? (
        <p role="alert" className="text-caution">
          {failed
            ? "Transaction history unavailable."
            : "Some accounts could not be read. History is incomplete."}{" "}
          <button type="button" className="underline" onClick={retry}>
            Retry
          </button>
        </p>
      ) : !rows.length ? (
        <p>No recent transactions returned.</p>
      ) : null}
      {!failed &&
        rows.map((tx, i) => {
          const date = new Date(tx.timestamp);
          return (
            <article
              key={JSON.stringify([tx.account_id, tx.tx_id, tx.timestamp, i])}
              className="rounded-2xl border border-border bg-card p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">
                  {tx.type === "INTERNAL_TRANSFER"
                    ? "Internal transfer"
                    : tx.type === "DEPOSIT"
                      ? "Deposit"
                      : tx.type === "WITHDRAWAL"
                        ? "Withdrawal"
                        : "Transfer"}
                </h3>
                <span className="break-all font-mono font-bold">
                  {amountLabel(tx)} {tx.asset}
                </span>
              </div>
              <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
                <div>
                  <dt className="text-muted-foreground">Account</dt>
                  <dd>
                    {tx.broker} · …{tx.account_id.slice(-6)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Local time</dt>
                  <dd>
                    {tx.timestamp && Number.isFinite(date.getTime())
                      ? date.toLocaleString()
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Status</dt>
                  <dd>{tx.status}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Transaction ID</dt>
                  <dd className="break-all font-mono">{tx.tx_id || "—"}</dd>
                </div>
              </dl>
            </article>
          );
        })}
    </section>
  );
}
