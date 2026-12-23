import "server-only";
import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { supabaseConfig } from "./supabase/config";
import type { Database } from "./supabase/types";

/**
 * Everything needed to take a payment and add the credit afterwards. Null if any
 * part is missing, so nobody can pay without the credit being added.
 *
 * `db` uses the secret key. It is the only thing that can change a balance, and
 * must never reach the browser.
 */
export function getPayments() {
  const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const supabaseKey = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!stripeKey || !webhookSecret || !supabaseKey || !supabaseConfig) return null;

  if (!/^(sk|rk)_test_/.test(stripeKey)) {
    console.error("Payments are off: STRIPE_SECRET_KEY is not a Stripe test key.");
    return null;
  }

  return {
    stripe: new Stripe(stripeKey, { timeout: 15_000, maxNetworkRetries: 1 }),
    webhookSecret,
    db: createClient<Database>(supabaseConfig.url, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      db: { timeout: 10_000, retry: false },
    }),
  };
}
