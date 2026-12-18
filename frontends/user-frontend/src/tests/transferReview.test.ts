import { test } from "node:test";
import assert from "node:assert/strict";
import { canApprove } from "../lib/transferReview.ts";
const plan = {
  plan_id: "review",
  broker_account_id: "demo",
  environment: "DEMO",
  dry_run: true,
  amount: "0.00001",
  asset: "USDT",
  physical_transfer_required: true,
  policy_decision: { eligible: true },
  route: { source_wallet: "funding", destination_wallet: "trading" },
  observed_at_ms: 100,
  valid_until_ms: 200,
};
test("internal approval is scoped to the same account, environment and time window", () => {
  assert.ok(canApprove(plan, "demo", "demo", 155));
  for (const time of [99, 200, 201])
    assert.ok(!canApprove(plan, "demo", "DEMO", time));
  assert.ok(!canApprove(plan, "other", "DEMO", 125));
  assert.ok(!canApprove(plan, "demo", "live", 125));
  assert.ok(!canApprove(plan, "demo", undefined, 125));
});
test("reject nonphysical, incomplete and refused plans", () => {
  for (const patch of [
    { physical_transfer_required: false },
    { route: null },
    { amount: "0.00" },
    { policy_decision: { eligible: false } },
    { amount: "-1" },
    { plan_id: "" },
  ])
    assert.ok(!canApprove({ ...plan, ...patch }, "demo", "demo", 150));
});
