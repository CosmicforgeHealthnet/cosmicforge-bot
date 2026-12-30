import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/api/client";

export function BrokerEvidence({ accountId }: { accountId: string }) {
  const detail = useQuery({
    queryKey: ["broker-detail", accountId],
    queryFn: () => api.brokerDetail(accountId),
    retry: false,
  });
  const runtime = useQuery({
    queryKey: ["runtime-evidence"],
    queryFn: api.runtimeEvidence,
    retry: false,
    staleTime: 10000,
    refetchInterval: 30000,
  });
  const state = runtime.data?.find((row) => row.account_id === accountId);
  return (
    <section className="md:col-span-2 rounded-xl border border-border p-3 break-words">
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-semibold">Account checks</h4>
        <button
          className="underline"
          disabled={detail.isFetching || runtime.isFetching}
          onClick={() => {
            void detail.refetch();
            void runtime.refetch();
          }}
        >
          Refresh checks
        </button>
      </div>
      {detail.isError ? (
        <p role="alert">Account status unavailable</p>
      ) : detail.data ? (
        <p>
          {detail.data.status} ·{" "}
          {detail.data.environment || "Environment unknown. Assume live."}
        </p>
      ) : (
        <p>Checking connection…</p>
      )}
      {runtime.isError ? (
        <p role="alert">Engine status unavailable</p>
      ) : runtime.isLoading ? (
        <p>Checking engine…</p>
      ) : !state ? (
        <p>No CATI engine observation for this account.</p>
      ) : (
        <>
          <p>
            Engine snapshot · {state.status || "Unknown"} ·{" "}
            {state.environment || "Unknown environment"}
          </p>
          {state.accountReconciliation && (
            <p>
              Broker reconciliation ·{" "}
              {state.accountReconciliation === "SYNCED_READ_ONLY"
                ? "Reconciled (read-only; no active strategy)"
                : state.accountReconciliation.replace(/_/g, " ")}
            </p>
          )}
          {state.strategyReconciliation && (
            <p>Strategy ownership · {state.strategyReconciliation === "SYNCED"
              ? "Assigned"
              : state.strategyReconciliation.replace(/_/g, " ")}</p>
          )}
          <p>
            System submission · {state.submissionGate === true ? "Open" : state.submissionGate === false ? "Closed" : "Unverified"}
          </p>
          <p>Account execution · {state.permission?.replace(/_/g, " ") || "Unverified"}</p>
          {state.reason && <p>{state.reason.replace(/_/g, " ")}</p>}
          {state.accountBlock && state.accountBlock !== state.reason && (
            <p>Account restriction · {state.accountBlock.replace(/_/g, " ")}</p>
          )}
          {state.uncertain != null && state.uncertain > 0 && (
            <p role="alert" className="text-loss">
              Protection unverified on {state.uncertain} positions. Check the
              broker directly.
            </p>
          )}
          <p className="text-muted-foreground text-xs">
            Fetched {new Date(runtime.dataUpdatedAt).toLocaleTimeString()}.
            Refresh before acting.
          </p>
        </>
      )}
    </section>
  );
}

export function TransferEvents({
  accountId,
  id,
}: {
  accountId: string;
  id: string;
}) {
  const [open, toggle] = useState(false);
  const query = useQuery({
    queryKey: ["transfer-events", accountId, id],
    enabled: open,
    retry: false,
    queryFn: () => api.transferEvents(accountId, id),
  });
  return (
    <div className="w-full">
      <button
        className="underline"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        {open ? "Hide" : "Show"} transfer history
      </button>
      {open &&
        (query.isError ? (
          <button onClick={() => query.refetch()}>
            History unavailable. Retry
          </button>
        ) : query.isLoading ? (
          <p>Loading events…</p>
        ) : !query.data?.length ? (
          <p>No events recorded.</p>
        ) : (
          <ol>
            {query.data.map((event, i) => (
              <li key={i}>
                {event.created_at} · {event.event_type} · {event.to_status}
              </li>
            ))}
          </ol>
        ))}
    </div>
  );
}
