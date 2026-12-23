"use server";

import { redirect } from "next/navigation";
import { adminAction, BROKEN, checkReason, finish, NO_KEY } from "@/lib/admin-actions";
import { auditChanges } from "@/lib/audit";
import { fromDubaiInput, toDubaiInput } from "@/lib/dates";
import { collectErrors, readText, type FormState } from "@/lib/form";
import { formatPercent, parseAed } from "@/lib/money";
import { isUuid } from "@/lib/uuid";

const MAX_USES = 100_000;
const readCount = (text: string) =>
  /^[1-9]\d{0,5}$/.test(text) && Number(text) <= MAX_USES ? Number(text) : null;

export async function savePromo(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase, adminId, db, isConfirmed } = await adminAction(formData);
  const id = readText(formData, "id");
  if (!isUuid(id)) return BROKEN;
  if (!db) return NO_KEY;
  const [{ data: old, error }, rules] = await Promise.all([
    supabase.from("promo_codes").select("*").eq("id", id).maybeSingle(),
    supabase.from("settings").select("max_discount_bps").single(),
  ]);
  if (error || rules.error) return BROKEN;

  const code = old?.code ?? readText(formData, "code").toUpperCase();
  const title = readText(formData, "title");
  // "8.5" → 850, the same two decimals as an amount.
  const percent = parseAed(readText(formData, "percent"));
  // An untouched time keeps its seconds.
  const readTime = (name: "starts_at" | "ends_at") => {
    const text = readText(formData, name).slice(0, 16);
    return old && toDubaiInput(old[name]) === text ? old[name] : fromDubaiInput(text);
  };
  const [startsAt, endsAt] = [readTime("starts_at"), readTime("ends_at")];
  const maxUses = readCount(readText(formData, "max_uses"));
  const perClient = readCount(readText(formData, "max_uses_per_client"));
  const isActive = readText(formData, "is_active") !== "no";
  const reason = readText(formData, "reason");
  const max = rules.data.max_discount_bps;

  const fieldErrors = collectErrors({
    code: /^[A-Z0-9]{3,20}$/.test(code) ? undefined : "Please use 3 to 20 letters and numbers, without spaces.",
    title: !title ? "Please enter a title." : title.length > 80 ? "Please use 80 characters or fewer." : undefined,
    percent: !percent
      ? "Please enter a percent, like 10."
      : percent > max
        ? `This can't be higher than ${formatPercent(max)}, the highest discount in Rules.`
        : undefined,
    starts_at: startsAt ? undefined : "Please choose a date and time.",
    ends_at: !endsAt
      ? "Please choose a date and time."
      : startsAt && Date.parse(endsAt) <= Date.parse(startsAt)
        ? "This must be after the start."
        : endsAt !== old?.ends_at && Date.parse(endsAt) <= Date.now()
          ? "This time has already passed."
          : undefined,
    max_uses: maxUses ? undefined : "Please enter a whole number up to 100,000.",
    max_uses_per_client: !perClient
      ? "Please enter a whole number, like 1."
      : maxUses && perClient > maxUses
        ? "This can't be higher than the total uses."
        : undefined,
    reason: old ? checkReason(reason) : undefined,
  });
  if (fieldErrors) return { fieldErrors };
  // Checked above. This is for TypeScript.
  if (!percent || !startsAt || !endsAt || !maxUses || !perClient) return BROKEN;

  const next = {
    code,
    title,
    percent_bps: percent,
    starts_at: startsAt,
    ends_at: endsAt,
    max_uses: maxUses,
    max_uses_per_client: perClient,
    is_offer: readText(formData, "is_offer") === "yes",
    is_active: isActive,
  };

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
        title: old ? "Check your changes" : "Check the new code",
        lines,
        warnings: [
          ...(old ? ["Stories that already used this code keep their discount."] : []),
          ...(next.is_offer && isActive && Date.parse(endsAt) > Date.now()
            ? ["Every client sees this offer on their home page while it runs."]
            : []),
        ],
        confirm: old ? "Save changes" : "Add promo code",
      },
    };
  }

  const problem = finish(
    (
      await db.rpc("save_promo", {
        p_admin_id: adminId,
        p_promo_id: id,
        p_code: next.code,
        p_title: next.title,
        p_percent_bps: next.percent_bps,
        p_starts_at: next.starts_at,
        p_ends_at: next.ends_at,
        p_max_uses: next.max_uses,
        p_max_uses_per_client: next.max_uses_per_client,
        p_is_active: next.is_active,
        p_is_offer: next.is_offer,
        p_reason: reason || null,
      })
    ).error,
  );
  if (problem) return problem;
  redirect("/admin/promos?saved=1");
}
