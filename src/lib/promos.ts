import type { Database } from "./supabase/types";

export type Promo = Database["public"]["Tables"]["promo_codes"]["Row"];

/** Where a code stands now, for the admin list. */
export function promoStatus(promo: Promo, uses: number, now = Date.now()): string {
  if (!promo.is_active) return "Switched off";
  if (Date.parse(promo.ends_at) <= now) return "Ended";
  if (uses >= promo.max_uses) return "Used up";
  if (Date.parse(promo.starts_at) > now) return "Not started yet";
  return promo.is_offer ? "Running, shown as an offer" : "Running";
}
