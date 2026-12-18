import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { TwoFASetup } from "@/components/Auth/TwoFA";
import { DeviceManagement } from "@/components/Auth/DeviceManagement";
import { api } from "@/api/client";
import { ConfirmationDialog } from "@/components/UI/ConfirmationDialog";

export default function SecuritySettings() {
  const profile = useQuery({
    queryKey: ["security-profile"],
    queryFn: api.getMe,
    staleTime: 0,
  });
  const enabled = profile.data?.is_2fa_enabled;
  const [editing, edit] = useState(false);
  const [code, setCode] = useState("");
  const close = () => {
    edit(false);
    setCode("");
  };
  const refresh = () => {
    close();
    void profile.refetch();
  };
  const disable = useMutation({
    mutationFn: () => api.disable2FA(code),
    onSuccess: refresh,
  });
  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <h1>Account security</h1>
      <section className="cx-box">
        <h2>Two-factor authentication</h2>
        {profile.isFetching ? (
          <p role="status">Checking protection…</p>
        ) : profile.isError || typeof enabled !== "boolean" ? (
          <p role="alert">
            Protection status unavailable.{" "}
            <button onClick={refresh}>Retry</button>
          </p>
        ) : (
          <>
            <p>
              {enabled
                ? "Enabled. You need an authenticator code to sign in."
                : "Disabled. Add an authenticator to protect your account."}
            </p>
            {!editing && (
              <button
                className="cx-action"
                onClick={() => {
                  disable.reset();
                  edit(true);
                }}
              >
                {enabled
                  ? "Disable two-factor authentication"
                  : "Set up authenticator"}
              </button>
            )}
            {editing && !enabled && (
              <>
                <TwoFASetup onComplete={refresh} />
                <button onClick={close}>Cancel setup</button>
              </>
            )}
            <ConfirmationDialog
              isOpen={editing && enabled}
              title="Disable two-factor authentication?"
              message="Your password alone will allow sign-in. Enter your current authenticator code to continue."
              confirmLabel="Disable protection"
              isLoading={disable.isPending}
              confirmDisabled={!/^\d{6}$/.test(code)}
              onClose={close}
              onConfirm={() => disable.mutate()}
            >
              <label>
                Authenticator code
                <input
                  className="block p-3 w-full"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </label>
              {disable.isError && <p role="alert">{disable.error.message}</p>}
            </ConfirmationDialog>
          </>
        )}
      </section>
      <section className="cx-box">
        <h2>Password</h2>
        <p>Use your verified email to reset your password.</p>
        <Link className="underline" to="/forgot-password">
          Reset password
        </Link>
      </section>
      <DeviceManagement />
    </div>
  );
}
