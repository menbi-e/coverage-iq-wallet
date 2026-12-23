import "server-only";
import { dubaiMonth, makeStatement, monthsBetween, type StatementData } from "./statement";
import type { createClient } from "./supabase/server";

type Supabase = NonNullable<Awaited<ReturnType<typeof createClient>>>;

/** One client's statement. An unknown month gives the newest one. */
export async function getStatement(supabase: Supabase, companyId: string, asked: unknown) {
  const first = await supabase
    .from("transactions")
    .select("created_at")
    .eq("company_id", companyId)
    .order("id")
    .limit(1)
    .maybeSingle();
  if (first.error) throw new Error(`Could not load transactions: ${first.error.message}`);

  const now = dubaiMonth(Date.now());
  const months = monthsBetween(first.data ? dubaiMonth(first.data.created_at) : now, now);
  const month = months.find((item) => item === asked) ?? now;
  const { data, error } = await supabase.rpc("statement_data", {
    p_company_id: companyId,
    p_month: `${month}-01`,
  });
  if (error) throw new Error(`Could not load statement: ${error.message}`);
  return {
    month,
    months,
    isRunning: month === now,
    ...makeStatement(data as unknown as StatementData),
  };
}
