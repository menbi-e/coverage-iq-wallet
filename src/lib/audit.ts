import { formatAed, formatPercent } from "./money";
import { STATUS_LABELS, TIERS } from "./stories";
import type { AuditAction, Json } from "./supabase/types";

export const AUDIT_ACTIONS: Record<AuditAction, string> = {
  story_logged: "Logged a placement",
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
  rules_changed: "Changed the money rules",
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
  is_active: "Shown to clients",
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
