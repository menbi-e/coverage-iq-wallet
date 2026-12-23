import "server-only";
import type { T } from "./i18n";
import { clientProblem, type PromoCheck } from "./stories";
import type { createClient } from "./supabase/server";
import { getWallet } from "./wallet";

type Supabase = NonNullable<Awaited<ReturnType<typeof createClient>>>;

/** Everything a client needs to choose a publication and see its real price. */
export async function getStoryOptions(supabase: Supabase, companyId: string) {
  const [{ wallet, rules }, terms, rewards, publications] = await Promise.all([
    getWallet(supabase),
    supabase.rpc("my_story_terms").single(),
    supabase.rpc("client_rewards", { p_company_id: companyId }),
    supabase
      .from("publications")
      .select("*")
      .eq("is_active", true)
      .order("price_fils", { ascending: false })
      .order("name"),
  ]);
  if (terms.error) throw new Error(`Could not load story terms: ${terms.error.message}`);
  if (rewards.error) throw new Error(`Could not load rewards: ${rewards.error.message}`);
  if (publications.error)
    throw new Error(`Could not load publications: ${publications.error.message}`);
  return { wallet, rules, terms: terms.data, rewards: rewards.data, publications: publications.data };
}

/** Checks a code for the logged-in client. `problem` is ready to show. */
export async function checkPromo(supabase: Supabase, typed: string, t: T): Promise<PromoCheck> {
  const { data, error } = await supabase.rpc("check_promo", { p_code: typed.slice(0, 40) }).single();
  if (error) throw new Error(`Could not check code: ${error.message}`);
  return {
    code: data.code,
    bps: data.percent_bps ?? 0,
    problem: data.problem && t(clientProblem(data.problem)),
  };
}
