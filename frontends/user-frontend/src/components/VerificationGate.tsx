import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "@/api/client";
import type { ReactNode } from "react";

export function VerificationGate({ children }: { children: ReactNode }) {
  const check = useQuery({
    queryKey: ["kyc-checklist"],
    queryFn: api.kycGetChecklist,
    gcTime: 0,
    retry: false,
  });
  if (check.isPending) return <p role="status">Checking case status…</p>;
  if (check.isError)
    return (
      <div role="alert">
        Verification status unavailable.{" "}
        <button className="cx-action" onClick={() => check.refetch()}>
          Retry
        </button>
      </div>
    );
  if (
    !["in_progress", "needs_resubmission", "rejected"].includes(
      check.data.case_status,
    )
  )
    return (
      <div className="mx-auto max-w-lg p-6 space-y-4">
        <h1 className="text-xl font-bold">
          Verification is unavailable for editing
        </h1>
        <Link className="cx-action" to="/dashboard/kyc">
          Review verification
        </Link>
      </div>
    );
  return children;
}
