import { after } from "next/server";
import type Stripe from "stripe";
import { syncCashRefund } from "@/lib/cash-refunds";
import { runBackgroundWork } from "@/lib/email/send";
import { getPayments } from "@/lib/payments";
import { isUuid } from "@/lib/uuid";

/**
 * The only place that adds top-up credit. Stripe calls it after a payment or a
 * refund, and calls again if it gets an error, so every step is safe to repeat.
 */
export async function POST(request: Request) {
  const payments = getPayments();
  if (!payments) return reply("Payments are not set up", 503);

  let event: Stripe.Event;
  try {
    event = await payments.stripe.webhooks.constructEventAsync(
      await request.text(),
      request.headers.get("stripe-signature") ?? "",
      payments.webhookSecret,
    );
  } catch {
    return reply("Invalid signature", 400);
  }
  // Sends the receipt or refund email once Stripe has its answer.
  after(() => runBackgroundWork());
  if (event.livemode) return reply("Live payments are not accepted", 400);

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.async_payment_failed":
    case "checkout.session.expired":
      break;
    case "refund.created":
    case "refund.updated":
    case "refund.failed": {
      const refundId = event.data.object.metadata?.cash_refund_id;
      if (!isUuid(refundId)) return reply("Ignored");
      try {
        const { error } = await syncCashRefund(payments, event.data.object.id, refundId);
        if (error) throw new Error(error.message);
      } catch (error) {
        console.error("Stripe refund webhook failed", event.id, refundId, error instanceof Error ? error.message : "");
        return reply("Could not save", 500);
      }
      return reply("OK");
    }
    default:
      return reply("Ignored");
  }

  const session = event.data.object;
  const topupId = session.metadata?.topup_id;
  // Not one of ours, for example another app on the same Stripe account.
  if (!isUuid(topupId)) return reply("Ignored");

  const { error } = await record(payments.db, event.type, session, topupId);
  if (error) {
    console.error("Stripe webhook failed", event.id, event.type, topupId, error.message);
    return reply("Could not save", 500);
  }
  return reply("OK");
}

function record(
  db: NonNullable<ReturnType<typeof getPayments>>["db"],
  type: string,
  session: Stripe.Checkout.Session,
  topupId: string,
) {
  const setStatus = (status: "processing" | "failed" | "cancelled") =>
    db.rpc("set_topup_status", { p_topup_id: topupId, p_status: status });

  if (type === "checkout.session.expired") return setStatus("cancelled");
  if (type === "checkout.session.async_payment_failed") return setStatus("failed");
  // Finished checkout, but the money is still on its way.
  if (session.payment_status !== "paid") return setStatus("processing");

  const intent = session.payment_intent;
  return db.rpc("add_topup", {
    p_topup_id: topupId,
    p_session_id: session.id,
    p_payment_intent_id: typeof intent === "string" ? intent : (intent?.id ?? null),
    p_paid_fils: session.amount_total,
    p_currency: session.currency,
  });
}

function reply(message: string, status = 200) {
  return new Response(message, { status });
}
