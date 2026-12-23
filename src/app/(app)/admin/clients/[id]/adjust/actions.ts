"use server";

import { redirect } from "next/navigation";
import { adminAction, BROKEN, checkReason, finish, NO_KEY } from "@/lib/admin-actions";
import { getClientCredit } from "@/lib/client-credit";
import { collectErrors, readText, type FormState } from "@/lib/form";
import { formatAed, parseAed } from "@/lib/money";
import { isUuid } from "@/lib/uuid";

export async function adjustCredit(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase, adminId, db, isConfirmed, expected } = await adminAction(formData);
  const companyId = readText(formData, "company_id");
  const adjustmentId = readText(formData, "adjustment_id");
  const direction = readText(formData, "direction");
  if (!isUuid(companyId) || !isUuid(adjustmentId) || !["add", "remove"].includes(direction)) return BROKEN;
  if (!db) return NO_KEY;

  const isAdding = direction === "add";
  const amount = parseAed(readText(formData, "amount"));
  const reason = readText(formData, "reason");
  const [credit, rules] = await Promise.all([
    getClientCredit(supabase, companyId),
    supabase.from("settings").select("topup_max_fils, credit_valid_months").single(),
  ]);
  if (rules.error) return BROKEN;
  const fieldErrors = collectErrors({
    amount: !amount
      ? "Please enter an amount in AED."
      : amount > rules.data.topup_max_fils
        ? `The most you can change at once is ${formatAed(rules.data.topup_max_fils)}.`
        : !isAdding && !isConfirmed && amount > credit.ready
          ? `The client has ${formatAed(credit.ready)} ready to spend. Credit on hold can't be removed.`
          : undefined,
    reason: checkReason(reason),
  });
  if (fieldErrors || !amount) return { fieldErrors: fieldErrors ?? {} };

  if (!isConfirmed) {
    const bonus = Math.min(amount, credit.readyBonus);
    return {
      review: {
        title: isAdding ? "Check the credit you add" : "Check the credit you remove",
        lines: [
          ["Ready to spend now", formatAed(credit.ready)],
          ...(isAdding
            ? ([
                ["Bonus credit added", `+ ${formatAed(amount)}`],
                ["Valid for", `${rules.data.credit_valid_months} months`],
              ] as [string, string][])
            : ([
                ["Bonus credit removed", `- ${formatAed(bonus)}`],
                ["Paid credit removed", `- ${formatAed(amount - bonus)}`],
              ] as [string, string][])),
          ["Ready to spend after", formatAed(credit.ready + (isAdding ? amount : -amount))],
        ],
        warnings: [
          ...(!isAdding && amount > bonus ? ["Part of this is credit the client paid for."] : []),
          "The client is notified and sees your reason.",
        ],
        confirm: `${isAdding ? "Add" : "Remove"} ${formatAed(amount)}`,
        expected: String(credit.ready),
      },
    };
  }

  const problem = finish(
    (
      await db.rpc("adjust_credit", {
        p_admin_id: adminId,
        p_adjustment_id: adjustmentId,
        p_company_id: companyId,
        p_direction: direction,
        p_amount_fils: amount,
        p_expected_ready_fils: Number(expected),
        p_reason: reason,
      })
    ).error,
  );
  if (problem) return problem;
  redirect(`/admin/clients/${companyId}?saved=1`);
}
