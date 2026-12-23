import "server-only";
import type { createClient } from "./supabase/server";
import { filterRange, type TransactionFilters } from "./transactions";

type Supabase = NonNullable<Awaited<ReturnType<typeof createClient>>>;

/** One company's history, newest first. */
export function queryTransactions(
  supabase: Supabase,
  companyId: string,
  filters: TransactionFilters = {},
) {
  let query = supabase
    .from("transactions")
    .select("*", { count: "exact" })
    .eq("company_id", companyId)
    .order("id", { ascending: false });
  const { fromTime, beforeTime } = filterRange(filters);
  if (filters.type) query = query.eq("type", filters.type);
  if (fromTime) query = query.gte("created_at", fromTime);
  if (beforeTime) query = query.lt("created_at", beforeTime);
  return query;
}
