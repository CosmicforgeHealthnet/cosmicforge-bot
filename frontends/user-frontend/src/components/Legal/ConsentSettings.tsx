import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { getLegalStatus, withdrawConsent } from "@/api/legal";
import { categoryLabel } from "@/utils/legalDocuments";

export function ConsentSettings() {
  const [selected, select] = useState("");
  const status = useQuery({
    queryKey: ["legal", "current"],
    queryFn: getLegalStatus,
    gcTime: 0,
  });
  const change = useMutation({
    mutationFn: (category: string) => withdrawConsent(category),
    onSuccess: () => {
      select("");
      return status.refetch();
    },
  });
  return (
    <section className="cx-box space-y-4">
      <h2 className="text-xl font-semibold">Your agreements</h2>
      {status.isError ? (
        <button
          className="text-link underline"
          onClick={() => status.refetch()}
        >
          Agreements unavailable. Retry
        </button>
      ) : status.isPending ? (
        <p role="status">Checking agreements…</p>
      ) : status.data.current?.length ? (
        status.data.current.map((id) => (
          <div key={id} className="border-t border-border pt-3">
            <div className="flex flex-wrap justify-between gap-3">
              <strong>{categoryLabel(id)}</strong>
              {selected !== id && (
                <button
                  type="button"
                  className="text-link underline"
                  disabled={change.isPending}
                  onClick={() => {
                    change.reset();
                    select(id);
                  }}
                >
                  Withdraw consent
                </button>
              )}
            </div>
            {selected === id && (
              <div className="space-y-3 py-3">
                <p>
                  Withdrawing consent may restrict account access, broker
                  connections or trading until you accept again. Check open
                  positions and running bots separately. Withdrawal does not
                  confirm that trading has stopped.
                </p>
                <div className="flex flex-wrap gap-4">
                  <button
                    disabled={change.isPending}
                    onClick={() => select("")}
                  >
                    Cancel
                  </button>
                  <button
                    className="text-loss underline"
                    disabled={change.isPending || status.isFetching}
                    onClick={() => change.mutate(id)}
                  >
                    Confirm withdrawal
                  </button>
                </div>
                {change.isError && (
                  <p role="alert">
                    Withdrawal unconfirmed.{" "}
                    <button
                      className="underline"
                      onClick={() => status.refetch()}
                    >
                      Check agreements again
                    </button>
                  </p>
                )}
              </div>
            )}
          </div>
        ))
      ) : (
        <p>No current agreements recorded.</p>
      )}
      {change.data && (
        <div role="status">
          <p>
            {categoryLabel(change.data.category)} ·{" "}
            {change.data.has_current_acceptance
              ? "An acceptance remains active."
              : "Consent withdrawn."}
          </p>
          {change.data.effects.map((e) => (
            <p key={e.code}>{e.description}</p>
          ))}
        </div>
      )}
    </section>
  );
}
