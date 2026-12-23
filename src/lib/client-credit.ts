import "server-only";
import type { createClient } from "./supabase/server";

type Supabase = NonNullable<Awaited<ReturnType<typeof createClient>>>;

/** One client's credit, split into paid and bonus, for admins. */
export async function getClientCredit(supabase: Supabase, companyId: string) {
  const { data: parts, error } = await supabase
    .from("credit_parts")
    .select("*, topup:topups(id, receipt_number)")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false })
    .order("kind", { ascending: false });
  if (error) throw new Error(`Could not load credit: ${error.message}`);

  const now = Date.now();
  const total = { readyPaid: 0, readyBonus: 0, heldPaid: 0, heldBonus: 0 };
  const usable = parts.map((part) => ({
    ...part,
    // Expired credit is gone, even before the hourly clean-up writes it down.
    is_expired: Date.parse(part.expires_at) <= now,
    ready_fils: Date.parse(part.expires_at) <= now ? 0 : part.available_fils,
  }));
  for (const part of usable) {
    if (part.kind === "paid") {
      total.readyPaid += part.ready_fils;
      total.heldPaid += part.held_fils;
    } else {
      total.readyBonus += part.ready_fils;
      total.heldBonus += part.held_fils;
    }
  }
  return {
    ...total,
    ready: total.readyPaid + total.readyBonus,
    held: total.heldPaid + total.heldBonus,
    parts: usable,
  };
}
