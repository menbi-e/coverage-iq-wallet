"use server";

import { redirect } from "next/navigation";
import { adminAction, BROKEN, checkReason, finish, NO_KEY } from "@/lib/admin-actions";
import { auditChanges } from "@/lib/audit";
import { collectErrors, readText, type FormState } from "@/lib/form";
import { parseAed } from "@/lib/money";
import { isTier } from "@/lib/stories";
import { isUuid } from "@/lib/uuid";

/** "UAE, KSA, uae" → ["UAE", "KSA"] */
function readList(text: string): string[] {
  const items = text.split(",").map((item) => item.trim()).filter(Boolean);
  const isSame = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  return items.filter((item, index) => items.findIndex((other) => isSame(other, item)) === index);
}

export async function savePublication(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase, adminId, db, isConfirmed } = await adminAction(formData);
  const id = readText(formData, "id");
  const tier = readText(formData, "tier");
  if (!isUuid(id) || !isTier(tier)) return BROKEN;
  if (!db) return NO_KEY;
  const { data: old, error: loadError } = await supabase.from("publications").select("*").eq("id", id).maybeSingle();
  if (loadError) return BROKEN;

  const price = parseAed(readText(formData, "price"));
  const days = Number(readText(formData, "turnaround_days"));
  const reason = readText(formData, "reason");
  const next = {
    name: readText(formData, "name"),
    tier,
    price_fils: price ?? 0,
    turnaround_days: days,
    audience: readText(formData, "audience"),
    sectors: readList(readText(formData, "sectors")),
    markets: readList(readText(formData, "markets")),
    languages: readList(readText(formData, "languages")),
    is_active: readText(formData, "is_active") !== "no",
  };
  const fieldErrors = collectErrors({
    name: !next.name ? "Please enter a name." : next.name.length > 60 ? "Please use 60 characters or fewer." : undefined,
    price: price ? undefined : "Please enter a price in AED.",
    turnaround_days: Number.isInteger(days) && days >= 1 && days <= 365 ? undefined : "Please enter 1 to 365 days.",
    audience: next.audience ? undefined : "Please describe the audience.",
    sectors: next.sectors.length ? undefined : "Please enter at least one.",
    markets: next.markets.length ? undefined : "Please enter at least one.",
    languages: next.languages.length ? undefined : "Please enter at least one.",
    reason: old ? checkReason(reason) : undefined,
  });
  if (fieldErrors) return { fieldErrors };

  if (!isConfirmed) {
    const lines = auditChanges(
      old && Object.fromEntries(Object.keys(next).map((key) => [key, old[key as keyof typeof next]])),
      next,
    )
      .filter(({ before, after }) => before !== after)
      .map(({ label, before, after }): [string, string] => [label, before ? `${before} → ${after}` : `${after}`]);
    if (!lines.length) return { error: "Nothing is different, so there is nothing to save." };
    return {
      review: {
        title: old ? "Check your changes" : "Check the new publication",
        lines,
        warnings: [
          ...(old && old.price_fils !== next.price_fils
            ? ["The new price is only for new requests. Existing stories keep their price."]
            : []),
          ...(old?.is_active && !next.is_active
            ? ["Clients can't see or request it any more. Its stories carry on."]
            : []),
        ],
        confirm: old ? "Save changes" : "Add publication",
      },
    };
  }

  const problem = finish(
    (
      await db.rpc("save_publication", {
        p_admin_id: adminId,
        p_publication_id: id,
        p_name: next.name,
        p_tier: next.tier,
        p_price_fils: next.price_fils,
        p_turnaround_days: next.turnaround_days,
        p_audience: next.audience,
        p_sectors: next.sectors,
        p_markets: next.markets,
        p_languages: next.languages,
        p_is_active: next.is_active,
        p_reason: reason || null,
      })
    ).error,
  );
  if (problem) return problem;
  redirect("/admin/publications?saved=1");
}
