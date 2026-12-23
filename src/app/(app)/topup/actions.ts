"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type Stripe from "stripe";
import { requireClient } from "@/lib/auth";
import { readText, type FormState } from "@/lib/form";
import { formatAed, parseWholeAed, topupAmountProblem } from "@/lib/money";
import { getPayments } from "@/lib/payments";
import { getWallet } from "@/lib/wallet";

const TRY_AGAIN = "We couldn't open the payment page. Nothing was charged. Please try again.";

export async function startTopup(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase, profile } = await requireClient();
  const payments = getPayments();
  if (!payments) return { error: "Payments are not switched on yet. Please contact your agency." };

  const { wallet, rules } = await getWallet(supabase);
  const amount = parseWholeAed(readText(formData, "amount"));
  const problem = topupAmountProblem(amount, rules, wallet.is_first_topup);
  if (problem || amount === null) return { error: problem ?? TRY_AGAIN };

  // The database works out every amount itself. The total the person saw is only
  // used to stop if it no longer matches.
  const { data: topup, error } = await payments.db.rpc("start_topup", {
    p_user_id: profile.id,
    p_credit_fils: amount,
    p_expected_total_fils: Number(readText(formData, "expected_total")) || 0,
  });
  if (error) {
    if (error.message === "price_changed")
      return { error: "The price has just changed. Please check the new total and try again." };
    console.error("Could not start top-up", error.message);
    return { error: TRY_AGAIN };
  }

  const origin = (await headers()).get("origin") ?? "";
  const lines: [string, number][] = [
    [`Wallet credit${topup.bonus_fils ? ` (plus ${formatAed(topup.bonus_fils)} bonus)` : ""}`, topup.credit_fils],
    ["VAT", topup.vat_fils],
  ];

  let session: Stripe.Checkout.Session;
  try {
    session = await payments.stripe.checkout.sessions.create(
      {
        mode: "payment",
        customer_email: profile.email,
        line_items: lines
          .filter(([, fils]) => fils > 0)
          .map(([name, fils]) => ({
            quantity: 1,
            price_data: { currency: "aed", unit_amount: fils, product_data: { name } },
          })),
        metadata: { topup_id: topup.id },
        success_url: `${origin}/topup/${topup.id}`,
        cancel_url: `${origin}/topup?cancelled=1`,
      },
      { idempotencyKey: `topup-${topup.id}` },
    );
    if (session.livemode || !session.url) throw new Error("Unexpected Stripe session");

    const linked = await payments.db.rpc("link_topup_checkout", {
      p_topup_id: topup.id,
      p_session_id: session.id,
    });
    if (linked.error) throw new Error(linked.error.message);
  } catch (cause) {
    console.error("Could not open checkout", topup.id, cause instanceof Error ? cause.message : "");
    await payments.db.rpc("set_topup_status", { p_topup_id: topup.id, p_status: "failed" });
    return { error: TRY_AGAIN };
  }

  redirect(session.url);
}
