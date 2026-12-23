import { formatDateTime } from "./dates";
import { formatAed, formatPercent } from "./money";
import { STATUS_LABELS, TIERS } from "./stories";
import type { AuditAction, Json } from "./supabase/types";

export const AUDIT_ACTIONS: Record<AuditAction, string> = {
  story_logged: "Logged a story",
  story_moved: "Moved a story forward",
  story_closed: "Ended a story",
  story_refunded: "Refunded a live story",
  credit_added: "Added credit",
  credit_removed: "Removed credit",
  refund_approved: "Approved a cash refund",
  refund_declined: "Declined a cash refund",
  cash_refund_paid: "Cash refund sent",
  cash_refund_failed: "Cash refund failed",
  publication_added: "Added a publication",
  publication_changed: "Changed a publication",
  rules_changed: "Changed the rules",
  promo_added: "Added a promo code",
  promo_changed: "Changed a promo code",
  nudge_changed: "Changed a reminder",
  story_results: "Changed the results of a story",
  referral_rewarded: "Invite reward added",
  referral_removed: "Invite reward removed",
};

export const isAuditAction = (value: unknown): value is AuditAction =>
  typeof value === "string" && Object.hasOwn(AUDIT_ACTIONS, value);

const LABELS: Record<string, string> = {
  ready_fils: "Ready to spend",
  held_fils: "On hold",
  refunded_fils: "Refunded so far",
  released_fils: "Returned to the client",
  charge_fils: "Client pays",
  cash_fils: "Cash, with VAT",
  price_fils: "Price",
  live_url: "Live link",
  tier: "Type",
  is_active: "Open to clients",
  turnaround_days: "Usual days",
  bonus_1_from_fils: "First bonus level starts at",
  bonus_1_bps: "First bonus level",
  bonus_2_from_fils: "Second bonus level starts at",
  bonus_2_bps: "Second bonus level",
  volume_discount_bps: "Discount for several stories",
  volume_discount_from_placement: "Discount starts from story number",
  volume_discount_window_days: "Discount counted over days",
  max_discount_bps: "Highest discount allowed",
  vat_bps: "VAT",
  first_topup_min_fils: "Smallest first top-up",
  topup_min_fils: "Smallest later top-up",
  credit_valid_months: "Credit valid for months",
  expiry_warning_days: "Expiry warning days",
  returned_credit_days: "Extra days for returned credit",
  low_balance_fils: "Low balance level",
  silver_from_fils: "Silver starts at",
  silver_free_digital_features: "Free digital features with Silver",
  gold_from_fils: "Gold starts at",
  gold_free_digital_features: "Free digital features with Gold",
  platinum_from_fils: "Platinum starts at",
  platinum_free_business_features: "Free business features with Platinum",
  free_digital_max_fils: "Highest price of a free digital feature",
  free_business_max_fils: "Highest price of a free business feature",
  tier_nudge_fils: "Reminder when this close to a tier",
  offer_ending_hours: "Offer reminder, hours before the end",
  percent_bps: "Percent off",
  starts_at: "Starts",
  ends_at: "Ends",
  max_uses: "Total uses",
  max_uses_per_client: "Uses per client",
  is_offer: "Shown as an offer",
  free_feature_tier: "Free feature from",
  is_on: "Sent to clients",
  referral_reward_fils: "Invite reward for each side",
  referral_min_topup_fils: "Smallest first top-up for an invite reward",
  referral_max_per_year: "Most invite rewards per client in a year",
  reach_estimate: "Estimated reach",
  reach_source: "Source of the reach",
  body: "Message",
};

const WORDS: Record<string, string> = {
  ...STATUS_LABELS,
  ...TIERS,
  not_published: "Not published",
  open: "Waiting for an answer",
  declined: "Declined",
};

function show(key: string, value: Json | undefined): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "number" && key.endsWith("_fils")) return formatAed(value);
  if (typeof value === "number" && key.endsWith("_bps")) return formatPercent(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string" && key.endsWith("_at")) return formatDateTime(value);
  // The file name means nothing to anyone.
  if (key === "screenshot") return `File ${String(value).split("/").at(-1)?.slice(0, 8)}`;
  if (key === "reach_estimate" && typeof value === "number") return value.toLocaleString("en-US");
  if (Array.isArray(value)) return value.join(", ");
  if (key === "status" || key === "tier") return WORDS[String(value)] ?? String(value);
  return String(value);
}

/** One row per value, with what it was and what it became. */
export function auditChanges(
  before: Record<string, Json> | null,
  after: Record<string, Json> | null,
) {
  const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])];
  return keys.map((key) => ({
    label: LABELS[key] ?? key.charAt(0).toUpperCase() + key.slice(1).replaceAll("_", " "),
    before: show(key, before?.[key]),
    after: show(key, after?.[key]),
  }));
}
