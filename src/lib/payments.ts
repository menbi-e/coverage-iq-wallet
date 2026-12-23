import "server-only";
import Stripe from "stripe";
import { createServiceClient } from "./supabase/service";

/**
 * Everything needed to take a payment and add the credit afterwards. Null if any
 * part is missing, so nobody can pay without the credit being added.
 */
export function getPayments() {
  const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const db = createServiceClient();
  if (!stripeKey || !webhookSecret || !db) return null;

  if (!/^(sk|rk)_test_/.test(stripeKey)) {
    console.error("Payments are off: STRIPE_SECRET_KEY is not a Stripe test key.");
    return null;
  }

  return {
    stripe: new Stripe(stripeKey, { timeout: 15_000, maxNetworkRetries: 1 }),
    webhookSecret,
    db,
  };
}
