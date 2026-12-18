import type {SubscriptionLike} from "@/utils/billingStatus"
import type {TransferPlan} from "@/lib/transferReview"
import type {MarketStatus} from "@/utils/multiAssetView"

export interface VerificationChecklist {
  case_status:string
  can_submit:boolean
  rejection_reason?:string
  checklist:{step:string;label:string;is_complete:boolean;awaiting_review?:boolean}[]
}
export interface VerificationRequirement {
  current_status:string|null
  is_satisfied:boolean
  kyc_required_for_trading?:boolean
  required_steps:string[]
  completed_steps:string[]
  blocked_actions?:string[]
}
export interface MaskedProfile {has_profile:boolean; full_legal_name_masked?:string; updated_at?:string}
export interface Broker {
 id:string;name:string;market_types:string[];logo?:string;connect_type?:string
 auth_fields:{name:string;label:string;type:string;required:boolean;help?:string;options?:(string|{label:string;value:string})[]}[]
 features:string[];required_permissions:string[];is_available:boolean;unavailable_reason?:string;signup_url?:string
}
export interface BrokerCheck {success:boolean;ok?:boolean;status?:string;error?:string;platform?:string;account?:string;balance?:number;currency?:string;details?:{equity?:number}}
export interface Transfer {id:string;status:string;amount:string;asset:string;source_wallet:string;destination_wallet:string;failure_reason?:string}
export interface BrokerReads {
 market:MarketStatus
 plan:TransferPlan & {broker:string;reason_codes?:string[];allocation?:string}
 policy: Record<string,string|number|boolean|string[]|null>
}
export interface Subscription extends SubscriptionLike {
 plan?: {id:string;name:string;price?:number;interval?:string;currency?:string}|null
 usage?:{bots?:number;brokers?:number}
 entitlements?:{max_bots?:number;max_brokers?:number}
}
export interface Invoice {id:string;date:string;amount:number|null;currency:string;status:string;pdf_url?:string}
export interface CatiPosition {trade_plan_id:string;symbol:string;side:string;quantity?:string;entry_price?:string;stop_price?:string;target_price?:string;protection?:{state:string;description?:string}}
export interface CatiTrade {asset:string|null; entry_price:string|null;exit_price:string|null;funding:string|null;quantity:string|null;trade_id:string;symbol:string;side:string;entry_time:number;exit_time:number|null;state:string;net_pnl:string|null;fees:string|null}
export interface CatiEvent {event_id:string;event_type:string;at:number;payload?:{message?:string}}
export interface CatiStatus {status:string;environment?:string;exchange?:string;kill_switch?:{engaged:boolean};engine?:{last_cycle_at:number;stale:boolean};eligibility?:{eligible_to_enter:boolean;severity:string;reason:string;suggested_action?:string;reason_code?:string};protection_uncertain?:{symbol:string}[];daily_loss?:{latched:boolean}}
export interface CatiResult {trades:number;wins:number;losses:number;net_pnl:string}
export type CatiWindow = CatiResult | {by_asset:Record<string,CatiResult>}
export interface CatiSummary {asset:string|null;windows:Record<string,CatiWindow>;equity?:{current:string|null;observed_at:number;asset:string}}
