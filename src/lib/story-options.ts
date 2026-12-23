import "server-only";
import type { createClient } from "./supabase/server";
import { getWallet } from "./wallet";

type Supabase = NonNullable<Awaited<ReturnType<typeof createClient>>>;

/** Everything a client needs to choose a publication and see its real price. */
export async function getStoryOptions(supabase: Supabase) {
  const [{ wallet, rules }, terms, publications] = await Promise.all([
    getWallet(supabase),
    supabase.rpc("my_story_terms").single(),
    supabase
      .from("publications")
      .select("*")
      .eq("is_active", true)
      .order("price_fils", { ascending: false })
      .order("name"),
  ]);
  if (terms.error) throw new Error(`Could not load story terms: ${terms.error.message}`);
  if (publications.error)
    throw new Error(`Could not load publications: ${publications.error.message}`);
  return { wallet, rules, terms: terms.data, publications: publications.data };
}
