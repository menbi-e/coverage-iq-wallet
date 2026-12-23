import { formatAed } from "./money";
import { TRANSACTION_TYPES, type Transaction } from "./transactions";
import type { TransactionType } from "./supabase/types";

/** What statement_data gives: everything for one month, read in one go. */
export type StatementData = {
  opening: Partial<Record<TransactionType, number>>;
  lines: Transaction[];
  discounts_fils: number;
};

/** The month in Dubai, like "2026-12". */
export const dubaiMonth = (time: string | number) =>
  new Date(new Date(time).getTime() + 4 * 3_600_000).toISOString().slice(0, 7);

export const monthName = (month: string) =>
  new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${month}-01T00:00:00Z`),
  );

/** Every month from the first one to the last one, newest first. */
export function monthsBetween(first: string, last: string): string[] {
  const months: string[] = [];
  const date = new Date(`${last}-01T00:00:00Z`);
  for (let month = last; month >= first; month = date.toISOString().slice(0, 7)) {
    months.push(month);
    date.setUTCMonth(date.getUTCMonth() - 1);
  }
  return months;
}

/**
 * Adds up one month from the transaction history. It stops with an error if the
 * sum isn't exactly the balance in the history, so a wrong statement is never shown.
 */
export function makeStatement({ opening: before, lines, discounts_fils }: StatementData) {
  const opening = (Object.entries(before) as [TransactionType, number][]).reduce(
    (sum, [type, fils]) => sum + TRANSACTION_TYPES[type].sign * fils,
    0,
  );
  const sum = (types: TransactionType[], part: "amount_fils" | "paid_fils" | "bonus_fils" = "amount_fils") =>
    lines
      .filter(({ type }) => types.includes(type))
      .reduce((total, line) => total + TRANSACTION_TYPES[line.type].sign * line[part], 0);

  // Every type that changes the total is in here exactly once.
  const always: [string, number][] = [
    ["Top-ups", sum(["topup"], "paid_fils")],
    ["Bonus", sum(["topup"], "bonus_fils")],
    ["Charges for live stories", sum(["deduct"])],
    ["Refunds of live stories", sum(["refund"])],
    ["Expired credit", sum(["expire"])],
  ];
  const sometimes: [string, number][] = [
    ["Invite rewards", sum(["referral_add"])],
    ["Invite rewards removed", sum(["referral_remove"])],
    ["Added by the agency", sum(["adjust_add"])],
    ["Removed by the agency", sum(["adjust_remove"])],
    ["Paid back in cash, before VAT", sum(["cash_refund", "cash_refund_returned"], "paid_fils")],
    ["Bonus removed with cash refunds", sum(["cash_refund", "cash_refund_returned"], "bonus_fils")],
  ];
  const changes = [...always, ...sometimes.filter(([, fils]) => fils !== 0)];
  const closing = changes.reduce((total, [, fils]) => total + fils, opening);

  let total = opening;
  const entries = lines.map((line) => {
    const { label, sign } = TRANSACTION_TYPES[line.type];
    total += sign * line.amount_fils;
    if (total !== line.ready_after_fils + line.held_after_fils)
      throw new Error(`Statement doesn't match the history at transaction ${line.id}`);
    return {
      id: line.id,
      date: line.created_at,
      label,
      description: line.description,
      reason: line.reason,
      amount: signedAed(sign * line.amount_fils, line.amount_fils),
      total: formatAed(total),
    };
  });
  if (closing !== total) throw new Error("Statement doesn't add up");

  return { opening, changes, closing, discounts: discounts_fils, entries };
}

export type Statement = ReturnType<typeof makeStatement>;

/** "+ 100 AED", "- 100 AED", or just the size when the total doesn't change. */
export function signedAed(change: number, size = Math.abs(change)): string {
  return `${change > 0 ? "+ " : change < 0 ? "- " : ""}${formatAed(size)}`;
}

/** What the numbers don't say by themselves. Also shown on the page. */
export function notes(statement: Statement): string[] {
  return [
    statement.discounts > 0
      ? `Discounts you got this month: ${formatAed(statement.discounts)}. They are already taken off the charges.`
      : "No discounts this month.",
    "The balance includes credit on hold. Putting credit on hold doesn't change it.",
  ];
}
