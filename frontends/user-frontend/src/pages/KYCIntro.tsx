import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { api } from "@/api/client";

const steps: Record<string, string> = {
  personal_info: "personal-info",
  id_document: "id-upload",
  face_verification: "face-verification",
};
export default function KYCIntro() {
  const navigate = useNavigate();
  const state = useQuery({
    queryKey: ["kyc", "overview"],
    gcTime: 0,
    retry: false,
    queryFn: async () => {
      const [status, requirements] = await Promise.all([
        api.kycGetStatus(),
        api.kycGetRequirements(),
      ]);
      const checklist =
        status.status === "in_progress"
          ? await api.kycGetChecklist()
          : undefined;
      return { status, requirements, checklist };
    },
  });
  const start = useMutation({
    mutationFn: api.kycStart,
    onSuccess: (result) =>
      navigate(
        result.status === "in_progress"
          ? "/dashboard/kyc/personal-info"
          : "/dashboard/kyc/status",
      ),
  });
  const { status, requirements, checklist } = state.data ?? {};
  const next = checklist?.checklist.find((step) => !step.is_complete)?.step;
  const restart =
    status && ["rejected", "needs_resubmission"].includes(status.status);
  return (
    <section className="mx-auto my-8 max-w-lg space-y-6 rounded-2xl border border-border bg-card p-5 sm:p-8">
      <ShieldCheck className="text-link" size={40} />
      <h1 className="text-3xl font-bold">Verify your identity</h1>
      <p className="text-muted-foreground">
        Prepare your personal details, a government-issued ID and a recent
        selfie. You can return here to check your progress.
      </p>
      {state.isError ? (
        <div role="alert">
          We couldn’t check your verification requirements.{" "}
          <button
            className="text-link underline"
            onClick={() => state.refetch()}
          >
            Retry
          </button>
        </div>
      ) : !status || !requirements ? (
        <p role="status">Checking requirements…</p>
      ) : (
        <>
          <p className="rounded-xl bg-secondary p-4">
            Status · {status.status?.replace(/_/g, " ") || "Not started"}
          </p>
          {checklist && (
            <ol className="space-y-3">
              {checklist.checklist.map((item) => (
                <li
                  className="flex flex-wrap justify-between gap-2"
                  key={item.step}
                >
                  {item.label}
                  <span className="text-muted-foreground">
                    {item.awaiting_review
                      ? "Awaiting review"
                      : item.is_complete
                        ? "Complete"
                        : "Needed"}
                  </span>
                </li>
              ))}
            </ol>
          )}
          <details>
            <summary className="cursor-pointer text-link">
              Why is this required?
            </summary>
            <p className="my-3">
              {requirements.kyc_required_for_trading
                ? "Identity verification is required for live trading."
                : "Your account currently has no identity requirement for live trading."}{" "}
              Other trading restrictions still apply.
            </p>
            {!!requirements.blocked_actions?.length && (
              <p>
                Restricted actions ·{" "}
                {requirements.blocked_actions
                  .map((v) => v.replace(/_/g, " "))
                  .join(", ")}
              </p>
            )}
          </details>
          {start.isError && (
            <p role="alert">
              Verification could not be started. Please try again.
            </p>
          )}
          {!status.has_case || restart ? (
            <button
              className="cx-action"
              disabled={start.isPending || state.isFetching}
              onClick={() => start.mutate()}
            >
              {start.isPending
                ? "Starting…"
                : restart
                  ? "Restart verification"
                  : "Start verification"}
            </button>
          ) : (
            <Link
              className="cx-action"
              to={
                next && steps[next]
                  ? "/dashboard/kyc/" + steps[next]
                  : "/dashboard/kyc/status"
              }
            >
              {next && steps[next] ? "Continue verification" : "Review status"}
            </Link>
          )}
        </>
      )}
      <Link className="block text-link underline" to="/dashboard/support">
        Get verification help
      </Link>
    </section>
  );
}
