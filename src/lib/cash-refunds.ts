import "server-only";
import Stripe from "stripe";
import type { getPayments } from "./payments";
import type { CashRefund } from "./refunds";

type Payments = NonNullable<ReturnType<typeof getPayments>>;
type Outcome = "paid" | "processing" | "failed";

function outcomeOf(refund: Stripe.Refund): Outcome {
  if (refund.status === "succeeded") return "paid";
  if (refund.status === "failed" || refund.status === "canceled") return "failed";
  return "processing";
}

/**
 * Stripe clearly said no, so no money moved. A timeout or an outage is not on
 * this list, because then the refund may have gone through.
 */
function isRefusal(error: unknown): boolean {
  return (
    error instanceof Stripe.errors.StripeInvalidRequestError ||
    error instanceof Stripe.errors.StripeCardError ||
    error instanceof Stripe.errors.StripeAuthenticationError ||
    error instanceof Stripe.errors.StripePermissionError
  );
}

/**
 * Sends one approved refund to Stripe. The credit is already set aside in the
 * database. If Stripe refuses, it goes back. If we can't tell, it stays set
 * aside until the webhook or "Check again" gives the answer.
 */
export async function sendCashRefund(
  { stripe, db }: Payments,
  refund: CashRefund,
  { isRetry = false } = {},
): Promise<Outcome> {
  let result: { status: Outcome; stripeId: string | null };
  try {
    const answer =
      (isRetry && (await findAtStripe(stripe, refund))) ||
      (await stripe.refunds.create(
        {
          payment_intent: refund.stripe_payment_intent_id,
          amount: refund.total_fils,
          metadata: { cash_refund_id: refund.id },
        },
        // Stripe treats a second call with the same key as the same refund.
        { idempotencyKey: `cash-refund-${refund.id}` },
      ));
    result = { status: outcomeOf(answer), stripeId: answer.id };
  } catch (error) {
    console.error("Stripe refund problem", refund.id, error instanceof Error ? error.message : "");
    if (!isRefusal(error)) return "processing";
    result = { status: "failed", stripeId: null };
  }

  const { error } = await db.rpc("settle_cash_refund", {
    p_cash_refund_id: refund.id,
    p_stripe_refund_id: result.stripeId,
    p_status: result.status,
  });
  if (error) {
    // Stripe's webhook will try to save it again.
    console.error("Could not save refund result", refund.id, error.message);
    return "processing";
  }
  return result.status;
}

/** Stripe forgets idempotency keys after a day, so a retry looks first. */
async function findAtStripe(stripe: Stripe, refund: CashRefund) {
  for await (const item of stripe.refunds.list({
    payment_intent: refund.stripe_payment_intent_id,
    limit: 100,
  }))
    if (item.metadata?.cash_refund_id === refund.id) return item;
  return null;
}

/** For the webhook. Asks Stripe for the newest state, because messages can arrive out of order. */
export async function syncCashRefund({ stripe, db }: Payments, stripeRefundId: string, id: string) {
  const refund = await stripe.refunds.retrieve(stripeRefundId);
  return db.rpc("settle_cash_refund", {
    p_cash_refund_id: id,
    p_stripe_refund_id: refund.id,
    p_status: outcomeOf(refund),
  });
}
