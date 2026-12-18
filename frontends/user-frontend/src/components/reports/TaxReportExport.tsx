import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { ReportsAPI } from "@/api/reports";
import { api } from "@/api/client";
import { Download } from "lucide-react";

export function TaxReportExport() {
  const currentYear = new Date().getUTCFullYear();
  const [year, choose] = useState(currentYear - 1);
  const [account, select] = useState("");
  const accounts = useQuery({
    queryKey: ["broker-accounts"],
    queryFn: api.getBrokerAccounts,
  });
  const selected = accounts.data?.accounts.some((a) => a.id === account);
  const summary = useQuery({
    queryKey: ["execution-tax", year, account],
    retry: false,
    gcTime: 0,
    enabled: !account || selected,
    queryFn: async () => {
      const report = await ReportsAPI.getTaxReport(year, {
        broker_account_id: account || undefined,
      });
      if (
        report.tax_year !== year ||
        !report.summary ||
        report.method !== "execution_based"
      )
        throw Error();
      return report;
    },
  });
  const download = useMutation({
    mutationFn: (format: "csv" | "json" | "pdf") =>
      ReportsAPI.downloadTaxReport(year, format, account || undefined),
  });
  const data = summary.data;
  const mixed = data?.trades?.some((t) => t.quote_currency !== data.currency);
  return (
    <section className="cx-box space-y-5">
      <h2 className="text-xl font-bold">Tax reports</h2>
      <p className="text-muted-foreground">
        Execution-based reporting for the UTC tax year. The service does not
        match lots using FIFO or LIFO. Check currencies and consult a tax
        professional before filing.
      </p>
      <fieldset disabled={download.isPending} className="flex flex-wrap gap-4">
        <label className="grid gap-1">
          Tax year
          <select
            className="p-2"
            value={year}
            onChange={(e) => {
              download.reset();
              choose(Number(e.target.value));
            }}
          >
            {Array.from(
              { length: currentYear - 2019 },
              (_, i) => currentYear - i,
            ).map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </label>
        <label className="grid min-w-0 gap-1">
          Account
          <select
            className="min-w-0 max-w-full p-2"
            value={account}
            onChange={(e) => {
              download.reset();
              select(e.target.value);
            }}
          >
            <option value="">All accounts</option>
            {account && !selected && (
              <option value={account}>Account unavailable</option>
            )}
            {accounts.data?.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label || a.broker_id} · {a.environment || "Unverified"} ·{" "}
                {a.id.slice(-5)}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      {accounts.isError && (
        <button
          className="text-link underline"
          onClick={() => accounts.refetch()}
        >
          Account list unavailable. Retry
        </button>
      )}
      {account && !selected ? (
        <p role="alert">Check your selection.</p>
      ) : summary.isError ? (
        <button
          className="text-link underline"
          onClick={() => summary.refetch()}
        >
          Summary unavailable. Retry
        </button>
      ) : !data ? (
        <p role="status">Preparing summary…</p>
      ) : mixed ? (
        <p role="alert">
          Quotes use different currencies. Check individual executions before
          using the exported totals.
        </p>
      ) : !data.summary.total_trades ? (
        <p role="status">No executions for this selection.</p>
      ) : (
        <>
          <p>
            {data.summary.total_trades} executions · {data.currency} ·{" "}
            {data.generated_at}
          </p>
          <dl className="grid gap-3 sm:grid-cols-2">
            {Object.entries({
              Gains: data.summary.total_gains,
              Losses: data.summary.total_losses,
              "P&L before fees": data.summary.net_pnl,
              Fees: data.summary.total_fees,
            }).map(([label, n]) => (
              <div key={label} className="rounded-xl bg-secondary p-4">
                <dt>{label}</dt>
                <dd className="text-lg font-bold tabular-nums">
                  {Number.isFinite(n)
                    ? n.toLocaleString(undefined, {
                        maximumSignificantDigits: 12,
                      })
                    : "—"}
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <div className="flex flex-wrap gap-3">
        {(["csv", "json", "pdf"] as const).map((f) => (
          <button
            key={f}
            className="cx-action"
            disabled={download.isPending || (!!account && !selected)}
            onClick={() => download.mutate(f)}
          >
            <Download size={16} />
            {download.variables === f && download.isPending
              ? "Preparing…"
              : "Export " + f.toUpperCase()}
          </button>
        ))}
      </div>
      {download.isError && (
        <p role="alert">Export unavailable. Check your connection and retry.</p>
      )}
    </section>
  );
}
