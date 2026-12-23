
import { notFound } from "next/navigation";
import { AmountRow } from "@/components/amount-row";
import { Sila } from "@/components/sila";
import { EN } from "@/lib/i18n";
import { getT, pageTitle } from "@/lib/i18n/server";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { formatAed, includedText, receiptName } from "@/lib/money";
import { isUuid } from "@/lib/uuid";
import { PrintButton } from "./print-button";

export const generateMetadata = pageTitle("Receipt");

/** Row Level Security decides who can see it: the company itself, and admins. */
export default async function ReceiptPage({ params }: PageProps<"/receipts/[id]">) {
  const { supabase } = await requireUser();
  const t = await getT();
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const { data: topup, error } = await supabase
    .from("topups")
    .select("*")
    .eq("id", id)
    .eq("status", "paid")
    .maybeSingle();
  if (error) throw new Error(`Could not load receipt: ${error.message}`);
  if (!topup?.receipt_number || !topup.paid_at) notFound();

  const included = includedText(topup.press_releases, topup.bios, EN);

  return (
    <div className="flex max-w-xl flex-col gap-8">
      <Sila page="receipt" />
      {t.lang === "ar" && <p className="text-muted print:hidden">{t("The receipt itself is in English.")}</p>}
      <article lang="en" dir="ltr" className="border border-line bg-white p-6 sm:p-10 print:border-0 print:p-0">
        <p className="font-heading font-semibold">Coverage IQ Wallet</p>
        <h1 className="mt-8 text-4xl">Receipt</h1>
        {topup.is_test && (
          <p className="mt-6 border border-accent p-3 text-center font-semibold text-accent">Test payment</p>
        )}
        <dl className="mt-8">
          <AmountRow label="Receipt number" value={receiptName(topup.receipt_number)} />
          <AmountRow label="Date" value={formatDate(topup.paid_at)} />
          <AmountRow label="Company" value={topup.company_name} />
        </dl>
        <dl className="mt-8">
          <AmountRow label="Credit" value={formatAed(topup.credit_fils)} />
          <AmountRow label="Bonus credit (free)" value={formatAed(topup.bonus_fils)} />
          <AmountRow label="VAT" value={formatAed(topup.vat_fils)} />
          <AmountRow strong label="Total paid" value={formatAed(topup.total_fils)} />
        </dl>
        {included && <p className="mt-6 text-muted">Included: {included}.</p>}
      </article>
      <PrintButton />
    </div>
  );
}
