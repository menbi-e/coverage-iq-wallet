import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReviewForm, SelectField, TextAreaField, TextField } from "@/components/review-form";
import { TextLink } from "@/components/text-link";
import { requireAdmin } from "@/lib/auth";
import { plainAed } from "@/lib/money";
import { TIERS } from "@/lib/stories";
import { isUuid } from "@/lib/uuid";
import { savePublication } from "../actions";

export const metadata: Metadata = { title: "Publication" };

/** /admin/publications/new adds one, any other id edits one. */
export default async function PublicationPage({ params }: PageProps<"/admin/publications/[id]">) {
  const { supabase } = await requireAdmin();
  const { id } = await params;
  const isNew = id === "new";
  if (!isNew && !isUuid(id)) notFound();
  const { data: item, error } = isNew
    ? { data: null, error: null }
    : await supabase.from("publications").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load publication: ${error.message}`);
  if (!isNew && !item) notFound();

  return (
    <div className="flex flex-col gap-10">
      <div>
        <TextLink href="/admin/publications">All publications</TextLink>
        <h1 className="mt-4 text-4xl break-words sm:text-5xl">{item?.name ?? "Add a publication"}</h1>
      </div>
      <ReviewForm action={savePublication}>
        <input type="hidden" name="id" value={item?.id ?? randomUUID()} />
        <TextField name="name" label="Name" maxLength={60} defaultValue={item?.name} />
        <SelectField name="tier" label="Type" defaultValue={item?.tier ?? "tier_1"}>
          {Object.entries(TIERS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <TextField
          name="price"
          label="Price (AED)"
          inputMode="decimal"
          autoComplete="off"
          maxLength={12}
          defaultValue={item ? plainAed(item.price_fils).replace(/\.00$/, "") : ""}
        />
        <TextField
          name="turnaround_days"
          label="Usual time (days)"
          inputMode="numeric"
          maxLength={3}
          defaultValue={item?.turnaround_days}
        />
        <TextAreaField
          name="audience"
          label="Audience"
          hint="Who reads it, in words. Leave out reader numbers you can't prove."
          maxLength={300}
          defaultValue={item?.audience}
        />
        {(["sectors", "markets", "languages"] as const).map((name) => (
          <TextField
            key={name}
            name={name}
            label={name.charAt(0).toUpperCase() + name.slice(1)}
            hint="Separate with commas."
            maxLength={300}
            defaultValue={item?.[name].join(", ")}
          />
        ))}
        <SelectField
          name="is_active"
          label="Can clients see it?"
          defaultValue={item?.is_active === false ? "no" : "yes"}
        >
          <option value="yes">Yes, show it</option>
          <option value="no">No, hide it</option>
        </SelectField>
        {item && <TextField name="reason" label="Reason for the change" maxLength={500} />}
      </ReviewForm>
    </div>
  );
}
