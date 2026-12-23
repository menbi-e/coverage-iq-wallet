import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AmountRow } from "@/components/amount-row";
import { Disclosure } from "@/components/disclosure";
import { ActionForm, Notice } from "@/components/form";
import { ReviewForm, TextField } from "@/components/review-form";
import { TextLink } from "@/components/text-link";
import { requireAdmin } from "@/lib/auth";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatAed, receiptName } from "@/lib/money";
import { CASH_REFUND_STATUS, REFUND_STATUS } from "@/lib/refunds";
import { isUuid } from "@/lib/uuid";
import { approveRefund, checkRefund, declineRefund } from "../actions";

export const metadata: Metadata = { title: "Refund request" };

export default async function RefundPage({ params }: PageProps<"/admin/refunds/[id]">) {
  const { supabase } = await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [{ data: request, error }, lines] = await Promise.all([
    supabase
      .from("refund_requests")
      .select(
        "*, company:companies!inner(id, name), story:stories!inner(id, title, publication_name), cash_refunds(*, topup:topups!inner(receipt_number))",
      )
      .eq("id", id)
      .order("created_at", { referencedTable: "cash_refunds" })
      .maybeSingle(),
    supabase.rpc("refund_request_lines", { p_request_id: id }),
  ]);
  if (error) throw new Error(`Could not load refund: ${error.message}`);
  if (lines.error) throw new Error(`Could not load refund amounts: ${lines.error.message}`);
  if (!request) notFound();
  const canPay = lines.data.length > 0;
  const hasFailed = request.cash_refunds.some(({ status }) => status === "failed");

  return (
    <div className="flex flex-col gap-12">
      <div>
        <TextLink href="/admin/refunds">All refunds</TextLink>
        <h1 className="mt-4 text-4xl sm:text-5xl">Refund request</h1>
        <p className="mt-4">
          <TextLink href={`/admin/clients/${request.company.id}`}>{request.company.name}</TextLink>
        </p>
        <TextLink href={`/admin/stories/${request.story.id}`}>
          {request.story.publication_name}: {request.story.title}
        </TextLink>
        <p className="mt-2 text-muted">
          Asked for {formatAed(request.paid_fils)} on {formatDate(request.created_at)}
        </p>
      </div>

      {request.cash_refunds.length > 0 && (
        <section>
          <h2 className="text-2xl">Payments through Stripe</h2>
          <ul className="mt-6 border-t border-line">
            {request.cash_refunds.map((refund) => (
              <li key={refund.id} className="flex flex-col gap-4 border-b border-line py-5">
                <div className="flex items-start justify-between gap-6">
                  <div>
                    <p className="font-semibold">{CASH_REFUND_STATUS[refund.status]}</p>
                    <p className="text-sm text-muted">
                      From {receiptName(refund.topup.receipt_number ?? 0)}, {formatDateTime(refund.created_at)}
                    </p>
                    <p className="text-sm text-muted">
                      {formatAed(refund.paid_fils)} credit and {formatAed(refund.vat_fils)} VAT
                    </p>
                  </div>
                  <p className="shrink-0 font-heading text-lg font-semibold">{formatAed(refund.total_fils)}</p>
                </div>
                {refund.status === "processing" && (
                  <div className="max-w-md">
                    <ActionForm
                      action={checkRefund}
                      submitLabel="Check again with Stripe"
                      pendingLabel="Checking..."
                      submitVariant="outline"
                    >
                      <input type="hidden" name="cash_refund_id" value={refund.id} />
                    </ActionForm>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {request.status === "open" ? (
        <section className="flex max-w-xl flex-col gap-6">
          <h2 className="text-2xl">Your answer</h2>
          {hasFailed && (
            <Notice tone="warning">
              Stripe didn&apos;t send the last refund, so the credit went back to the client. You can try again.
            </Notice>
          )}
          {canPay ? (
            <>
              <dl>
                {lines.data.map((line) => (
                  <AmountRow
                    key={line.receipt_number}
                    label={`Can be paid back from ${receiptName(line.receipt_number)}, with VAT`}
                    value={formatAed(line.paid_fils + line.vat_fils)}
                  />
                ))}
              </dl>
              <ReviewForm
                key={request.cash_refunds.length}
                action={approveRefund}
                submitLabel="Approve and check amounts"
              >
                <input type="hidden" name="request_id" value={request.id} />
                <TextField name="note" label="Reason for approving (the client sees this)" maxLength={500} />
              </ReviewForm>
            </>
          ) : (
            <Notice tone="info">
              Nothing can be paid back now. The paid credit from this story has been used, is on hold or has
              expired.
            </Notice>
          )}
          <Disclosure label="Decline this request">
            <ActionForm
              action={declineRefund}
              submitLabel="Decline, the client keeps the credit"
              pendingLabel="Saving..."
              submitVariant="outline"
              fields={[{ name: "note", label: "Reason for declining (the client sees this)", maxLength: 500 }]}
            >
              <input type="hidden" name="request_id" value={request.id} />
            </ActionForm>
          </Disclosure>
        </section>
      ) : (
        <section>
          <h2 className="text-2xl">{REFUND_STATUS[request.status]}</h2>
          <p className="mt-3 break-words">{request.note}</p>
          {request.handled_at && <p className="text-sm text-muted">{formatDateTime(request.handled_at)}</p>}
        </section>
      )}
    </div>
  );
}
