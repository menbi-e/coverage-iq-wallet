import "server-only";
import type { GuideData } from "./guide";
import { countUnread } from "./notifications";
import type { createClient } from "./supabase/server";
import { getWallet } from "./wallet";

type Supabase = NonNullable<Awaited<ReturnType<typeof createClient>>>;

/** What the guide talks about. Null when it is turned off or can't be loaded. */
export async function loadGuide(
  supabase: Supabase,
  profile: { id: string; full_name: string; company: { id: string; name: string } },
): Promise<GuideData | null> {
  try {
    // All at once, so the guide adds as little waiting as possible to a page.
    const [own, { wallet, rules }, discounts, rewards, publications, stories, topups, unread] = await Promise.all([
      supabase.from("profiles").select("guide_on").eq("id", profile.id).single(),
      getWallet(supabase),
      supabase.rpc("my_next_discounts"),
      supabase.rpc("client_rewards", { p_company_id: profile.company.id }),
      supabase.from("publications").select("price_fils").eq("is_active", true),
      supabase.from("stories").select("status, ended_by, next_choice").eq("company_id", profile.company.id),
      supabase
        .from("topups")
        .select("id", { count: "exact", head: true })
        .eq("company_id", profile.company.id)
        .eq("status", "paid"),
      countUnread(supabase),
    ]);
    for (const { error } of [own, discounts, rewards, publications, stories, topups])
      if (error) throw new Error(error.message);
    if (!own.data!.guide_on) return null;
    return {
      name: profile.full_name,
      companyName: profile.company.name,
      hasToppedUp: (topups.count ?? 0) > 0,
      wallet,
      rules,
      discounts: discounts.data!,
      rewards: rewards.data!,
      prices: publications.data!.map(({ price_fils }) => price_fils),
      stories: stories.data!,
      unread,
    };
  } catch (error) {
    console.error("Could not load the guide", error instanceof Error ? error.message : "");
    return null;
  }
}
