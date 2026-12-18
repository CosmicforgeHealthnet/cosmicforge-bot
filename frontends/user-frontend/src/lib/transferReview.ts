export interface TransferPlan {
  plan_id: string;
  broker_account_id: string;
  environment: string;
  physical_transfer_required: boolean;
  policy_decision: { eligible: boolean };
  dry_run: boolean;
  amount: string;
  asset: string;
  observed_at_ms: number;
  valid_until_ms: number;
  route: { source_wallet: string; destination_wallet: string } | null;
}

export function canApprove(
  plan: TransferPlan,
  account: string,
  environment: string | undefined,
  now: number,
) {
  return (
    plan?.dry_run === true &&
    plan.broker_account_id === account &&
    !!environment &&
    environment.toUpperCase() === plan.environment?.toUpperCase() &&
    plan.physical_transfer_required === true &&
    plan.policy_decision?.eligible === true &&
    !!plan.plan_id &&
    !!plan.route?.source_wallet &&
    !!plan.route.destination_wallet &&
    plan.route.source_wallet !== plan.route.destination_wallet &&
    !!plan.asset &&
    /^\d+(\.\d+)?$/.test(plan.amount) &&
    /[1-9]/.test(plan.amount) &&
    Number.isFinite(plan.observed_at_ms) &&
    Number.isFinite(plan.valid_until_ms) &&
    plan.observed_at_ms <= now &&
    now < plan.valid_until_ms
  );
}
