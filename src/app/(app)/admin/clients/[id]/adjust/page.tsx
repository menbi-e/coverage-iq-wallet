import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AmountRow } from "@/components/amount-row";
import { ReviewForm, SelectField, TextField } from "@/components/review-form";
import { TextLink } from "@/components/text-link";
import { requireAdmin } from "@/lib/auth";
import { getClientCredit } from "@/lib/client-credit";
import { formatAed } from "@/lib/money";
import { isUuid } from "@/lib/uuid";
import { adjustCredit } from "./actions";

export const metadata: Metadata = { title: "Add or remove credit" };

export default async function AdjustPage({ params }: PageProps<"/admin/clients/[id]/adjust">) {
  const { supabase } = await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [{ data: client, error }, credit] = await Promise.all([
    supabase
      .from("profiles")
      .select("company:companies!inner(name)")
      .eq("company_id", id)
      .eq("role", "client")
      .limit(1)
      .maybeSingle(),
    getClientCredit(supabase, id),
  ]);
  if (error) throw new Error(`Could not load client: ${error.message}`);
  if (!client) notFound();

  return (
    <div className="flex flex-col gap-10">
      <div>
        <TextLink href={`/admin/clients/${id}`}>{client.company.name}</TextLink>
        <h1 className="mt-4 text-4xl sm:text-5xl">Add or remove credit</h1>
        <p className="mt-4 max-w-xl text-muted">
          Added credit is bonus credit, so it can never be paid out as cash. Removing takes credit
          you added first, then other bonus, then paid credit. Credit on hold is never touched.
        </p>
      </div>
      <dl className="max-w-xl">
        <AmountRow label="Ready to spend" value={formatAed(credit.ready)} />
        <AmountRow label="On hold" value={formatAed(credit.held)} />
      </dl>
      <ReviewForm action={adjustCredit} submitLabel="Check the change">
        <input type="hidden" name="company_id" value={id} />
        <input type="hidden" name="adjustment_id" value={randomUUID()} />
        <SelectField name="direction" label="What do you want to do?">
          <option value="add">Add credit</option>
          <option value="remove">Remove credit</option>
        </SelectField>
        <TextField name="amount" label="Amount (AED)" inputMode="decimal" autoComplete="off" maxLength={12} />
        <TextField name="reason" label="Reason (the client sees this)" maxLength={500} />
      </ReviewForm>
    </div>
  );
}
