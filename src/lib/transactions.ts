import { dubaiDayStart } from "./dates";
import type { Phrase } from "./i18n";
import type { Database, TransactionType } from "./supabase/types";

export type Transaction = Database["public"]["Tables"]["transactions"]["Row"];

/** What each type is called, and what it does to the total in the wallet. */
export const TRANSACTION_TYPES: Record<TransactionType, { label: Phrase; sign: 1 | 0 | -1 }> = {
  topup: { label: "Top-up", sign: 1 },
  hold: { label: "Put on hold", sign: 0 },
  release: { label: "Returned to balance", sign: 0 },
  deduct: { label: "Charged", sign: -1 },
  refund: { label: "Refund", sign: 1 },
  expire: { label: "Expired", sign: -1 },
  adjust_add: { label: "Added by the agency", sign: 1 },
  adjust_remove: { label: "Removed by the agency", sign: -1 },
  cash_refund: { label: "Cash refund", sign: -1 },
  cash_refund_returned: { label: "Cash refund returned", sign: 1 },
  referral_add: { label: "Invite reward", sign: 1 },
  referral_remove: { label: "Invite reward removed", sign: -1 },
};

export const isTransactionType = (value: unknown): value is TransactionType =>
  typeof value === "string" && Object.hasOwn(TRANSACTION_TYPES, value);

export type TransactionFilters = { type?: TransactionType; from?: string; to?: string };

/** Reads filters from the web address and drops anything that isn't valid. */
export function readFilters(
  params: Record<string, string | string[] | undefined>,
): TransactionFilters {
  const day = (value: unknown) =>
    typeof value === "string" && dubaiDayStart(value) ? value : undefined;
  return {
    type: isTransactionType(params.type) ? params.type : undefined,
    from: day(params.from),
    to: day(params.to),
  };
}

export function filterParams(filters: TransactionFilters): URLSearchParams {
  return new URLSearchParams(
    Object.entries(filters).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
}

/** The same filters as database conditions. Both days are included. */
export function filterRange(filters: TransactionFilters) {
  return {
    fromTime: filters.from ? dubaiDayStart(filters.from) : null,
    beforeTime: filters.to ? dubaiDayStart(filters.to, 1) : null,
  };
}
