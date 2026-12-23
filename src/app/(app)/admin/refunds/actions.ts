"use server";

import { redirect } from "next/navigation";
import { adminAction, BROKEN, checkReason, finish, NO_KEY } from "@/lib/admin-actions";
import { sendCashRefund } from "@/lib/cash-refunds";
import { collectErrors, readText, type FormState } from "@/lib/form";
import { formatAed } from "@/lib/money";
import { getPayments } from "@/lib/payments";
import { isUuid } from "@/lib/uuid";

const NO_STRIPE: FormState = {
  error: "Stripe is not set up in Vercel, so refunds can't be sent. Nothing was changed.",
};

export async function approveRefund(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase, adminId, isConfirmed, expected } = await adminAction(formData);
  const requestId = readText(formData, "request_id");
  const note = readText(formData, "note");
  if (!isUuid(requestId)) return BROKEN;
  const payments = getPayments();
  if (!payments) return NO_STRIPE;
  const fieldErrors = collectErrors({ note: checkReason(note) });
  if (fieldErrors) return { fieldErrors };

  if (!isConfirmed) {
    const { data: lines, error } = await supabase.rpc("refund_request_lines", { p_request_id: requestId });
    if (error) return BROKEN;
    if (!lines.length)
      return { error: "There is no unused paid credit left to refund for this story. You can decline the request." };
    const { data: request } = await supabase
      .from("refund_requests")
      .select("story_id")
      .eq("id", requestId)
      .single();
    const invite = request && (await supabase.rpc("refund_invite_credit", { p_story_id: request.story_id }));
    if (!invite || invite.error) return BROKEN;
    const sum = (key: "paid_fils" | "vat_fils" | "bonus_fils") =>
      lines.reduce((total, line) => total + line[key], 0);
    const total = sum("paid_fils") + sum("vat_fils");
    return {
      review: {
        title: "Check the cash refund",
        lines: [
          ["Unused paid credit", formatAed(sum("paid_fils"))],
          ["VAT on that part", formatAed(sum("vat_fils"))],
          ["Goes to the client's card", formatAed(total)],
          ["Unused bonus removed", formatAed(sum("bonus_fils"))],
          ["Leaves the wallet", formatAed(sum("paid_fils") + sum("bonus_fils"))],
        ],
        warnings: [
          ...(invite.data > 0
            ? [
                `This is the client's first top-up and it came with an invite. ${formatAed(invite.data)} of their unused invite reward is removed too, and what is unused of the reward for the client who invited them.`,
              ]
            : []),
          "The money goes back through Stripe, in test mode. If Stripe refuses, the credit returns to the wallet.",
        ],
        confirm: `Pay back ${formatAed(total)}`,
        expected: String(total),
      },
    };
  }

  // First the credit is set aside, then Stripe is asked.
  const { data: refunds, error } = await payments.db.rpc("approve_refund", {
    p_admin_id: adminId,
    p_request_id: requestId,
    p_note: note,
    p_expected_total_fils: Number(expected),
  });
  if (error) return finish(error) ?? BROKEN;
  for (const refund of refunds) await sendCashRefund(payments, refund);
  finish(null);
  redirect(`/admin/refunds/${requestId}`);
}

export async function declineRefund(_: FormState, formData: FormData): Promise<FormState> {
  const { adminId, db } = await adminAction(formData);
  const requestId = readText(formData, "request_id");
  const note = readText(formData, "note");
  if (!isUuid(requestId)) return BROKEN;
  if (!db) return NO_KEY;
  const fieldErrors = collectErrors({ note: checkReason(note) });
  if (fieldErrors) return { fieldErrors, values: { note } };
  const { error } = await db.rpc("decline_refund", {
    p_admin_id: adminId,
    p_request_id: requestId,
    p_note: note,
  });
  return finish(error) ?? { success: "Saved. The client has been notified." };
}

/** For a refund Stripe hasn't answered. It can't be sent twice. */
export async function checkRefund(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await adminAction(formData);
  const id = readText(formData, "cash_refund_id");
  if (!isUuid(id)) return BROKEN;
  const payments = getPayments();
  if (!payments) return NO_STRIPE;
  const { data: refund, error } = await supabase.from("cash_refunds").select("*").eq("id", id).maybeSingle();
  if (error || !refund) return BROKEN;
  const status = refund.status === "processing" ? await sendCashRefund(payments, refund, { isRetry: true }) : refund.status;
  finish(null);
  return status === "processing"
    ? { success: "Stripe is still working on it. The credit stays on hold until it answers." }
    : {};
}
