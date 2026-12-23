import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReviewForm, SelectField, TextField } from "@/components/review-form";
import { TextLink } from "@/components/text-link";
import { requireAdmin } from "@/lib/auth";
import { toDubaiInput } from "@/lib/dates";
import { formatPercent } from "@/lib/money";
import { isUuid } from "@/lib/uuid";
import { savePromo } from "../actions";

export const metadata: Metadata = { title: "Promo code" };

/** /admin/promos/new adds one, any other id edits one. */
export default async function PromoPage({ params }: PageProps<"/admin/promos/[id]">) {
  const { supabase } = await requireAdmin();
  const { id } = await params;
  const isNew = id === "new";
  if (!isNew && !isUuid(id)) notFound();
  const [{ data: promo, error }, rules] = await Promise.all([
    isNew
      ? { data: null, error: null }
      : supabase.from("promo_codes").select("*").eq("id", id).maybeSingle(),
    supabase.from("settings").select("max_discount_bps").single(),
  ]);
  if (error) throw new Error(`Could not load promo code: ${error.message}`);
  if (rules.error) throw new Error(`Could not load rules: ${rules.error.message}`);
  if (!isNew && !promo) notFound();
  const yesNo = (
    <>
      <option value="yes">Yes</option>
      <option value="no">No</option>
    </>
  );

  return (
    <div className="flex flex-col gap-10">
      <div>
        <TextLink href="/admin/promos">All promo codes</TextLink>
        <h1 className="mt-4 text-4xl break-words sm:text-5xl">{promo?.code ?? "Add a promo code"}</h1>
      </div>
      <ReviewForm action={savePromo}>
        <input type="hidden" name="id" value={promo?.id ?? randomUUID()} />
        {promo ? (
          <input type="hidden" name="code" value={promo.code} />
        ) : (
          <TextField
            name="code"
            label="Code"
            hint="What clients type, like EID10. It can't be changed later."
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={20}
          />
        )}
        <TextField
          name="title"
          label="Title"
          hint="Clients see this when it's shown as an offer."
          maxLength={80}
          defaultValue={promo?.title}
        />
        <TextField
          name="percent"
          label="Percent off a story"
          hint={`Up to ${formatPercent(rules.data.max_discount_bps)}, the highest discount in Rules.`}
          inputMode="decimal"
          autoComplete="off"
          maxLength={5}
          defaultValue={promo ? promo.percent_bps / 100 : ""}
        />
        <div className="grid gap-6 sm:grid-cols-2 sm:items-end">
          <TextField
            name="starts_at"
            label="Starts (Dubai time)"
            type="datetime-local"
            defaultValue={toDubaiInput(promo?.starts_at ?? new Date().toISOString())}
          />
          <TextField
            name="ends_at"
            label="Ends (Dubai time)"
            type="datetime-local"
            defaultValue={promo ? toDubaiInput(promo.ends_at) : ""}
          />
          <TextField
            name="max_uses"
            label="Total uses"
            inputMode="numeric"
            maxLength={6}
            defaultValue={promo?.max_uses}
          />
          <TextField
            name="max_uses_per_client"
            label="Uses per client"
            inputMode="numeric"
            maxLength={6}
            defaultValue={promo?.max_uses_per_client ?? 1}
          />
        </div>
        <SelectField
          name="is_offer"
          label="Show it as an offer?"
          hint="Clients see it on their home page with a countdown, until it ends."
          defaultValue={promo?.is_offer ? "yes" : "no"}
        >
          {yesNo}
        </SelectField>
        <SelectField
          name="is_active"
          label="Is it switched on?"
          defaultValue={promo?.is_active === false ? "no" : "yes"}
        >
          {yesNo}
        </SelectField>
        {promo && <TextField name="reason" label="Reason for the change" maxLength={500} />}
      </ReviewForm>
    </div>
  );
}
