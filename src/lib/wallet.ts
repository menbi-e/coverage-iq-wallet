import "server-only";
import type { createClient } from "./supabase/server";

type Supabase = NonNullable<Awaited<ReturnType<typeof createClient>>>;

export async function getWallet(supabase: Supabase) {
  const [wallet, rules] = await Promise.all([
    supabase.rpc("my_wallet").single(),
    supabase.from("settings").select("*").single(),
  ]);
  if (wallet.error) throw new Error(`Could not load wallet: ${wallet.error.message}`);
  if (rules.error) throw new Error(`Could not load settings: ${rules.error.message}`);
  return { wallet: wallet.data, rules: rules.data };
}
