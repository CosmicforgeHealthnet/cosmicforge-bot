import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthContext";
import { api } from "@/api/client";
import { ConfirmationDialog } from "../UI/ConfirmationDialog";

export function DeviceManagement() {
  const { logout } = useAuth();
  const list = useQuery({
    queryKey: ["sessions"],
    queryFn: api.getSessions,
    staleTime: 0,
  });
  const [target, select] = useState<string | null>(null);
  const revoke = useMutation({
    mutationFn: async (id: string) => {
      if (id === "*") await api.logoutAll();
      else await api.revokeSession(id);
    },
    onSuccess: (_, id) => {
      select(null);
      if (id === "*") logout();
      else void list.refetch();
    },
  });
  return (
    <section className="cx-box">
      <h2>Active sessions</h2>
      <p>
        The service does not identify this device or provide historical
        sign-ins. Times are local.
      </p>
      {list.isLoading ? (
        <p role="status">Checking sessions…</p>
      ) : list.isError ? (
        <p role="alert">
          Sessions unavailable.{" "}
          <button onClick={() => list.refetch()}>Retry</button>
        </p>
      ) : list.data?.sessions.length ? (
        list.data.sessions.map((s) => (
          <div
            className="flex flex-wrap gap-3 justify-between border-t pt-4 items-center"
            key={s.id}
          >
            <div>
              <strong>{s.device || "Unknown device"}</strong>
              <p>
                {s.ip || "Unknown IP"} ·{" "}
                {new Date(s.created_at).toLocaleString()}
              </p>
            </div>
            <button
              className="underline"
              onClick={() => {
                revoke.reset();
                select(s.id);
              }}
            >
              Revoke session
            </button>
          </div>
        ))
      ) : (
        <p>No active sessions returned.</p>
      )}
      <button
        className="cx-action"
        onClick={() => {
          revoke.reset();
          select("*");
        }}
      >
        Sign out everywhere
      </button>
      <ConfirmationDialog
        isOpen={target !== null}
        title={
          target === "*" ? "Sign out on every device?" : "Revoke this session?"
        }
        message={
          target === "*"
            ? "This includes your current browser. Running bots will not be stopped."
            : "This may include your current device. Existing access may continue until its token expires."
        }
        isLoading={revoke.isPending}
        onClose={() => select(null)}
        onConfirm={() => target && revoke.mutate(target)}
      >
        {revoke.isError && (
          <p role="alert">
            Could not confirm revocation. Refresh sessions and try again.
          </p>
        )}
      </ConfirmationDialog>
    </section>
  );
}
