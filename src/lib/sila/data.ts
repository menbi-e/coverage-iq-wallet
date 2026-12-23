import "server-only";
import type { requireClient } from "../auth";
import { dubaiMonth } from "../statement";
import { getStoryOptions } from "../story-options";
import type { SilaData } from "./answer";

type Client = Awaited<ReturnType<typeof requireClient>>;

/**
 * What Sila may use for an answer, read with the client's own login, so the
 * database only gives their own rows. Null when they turned her off.
 */
export async function loadSila({ supabase, profile }: Client): Promise<SilaData | null> {
  const companyId = profile.company.id;
  const [own, options, discounts, stories, offers, invites, parts] = await Promise.all([
    supabase.from("profiles").select("guide_on").eq("id", profile.id).single(),
    getStoryOptions(supabase, companyId),
    supabase.rpc("my_next_discounts"),
    supabase.from("stories").select("*").eq("company_id", companyId).order("created_at", { ascending: false }).order("id"),
    supabase.rpc("my_offers"),
    supabase.rpc("my_invites").single(),
    supabase
      .from("credit_parts")
      .select("available_fils, expires_at")
      .eq("company_id", companyId)
      .gt("available_fils", 0)
      .gt("expires_at", new Date().toISOString())
      .order("expires_at"),
  ]);
  for (const { error } of [own, discounts, stories, offers, invites, parts])
    if (error) throw new Error(`Could not load the guide's answer: ${error.message}`);
  if (!own.data!.guide_on) return null;

  const first = parts.data![0];
  return {
    companyName: profile.company.name,
    wallet: options.wallet,
    rules: options.rules,
    included: options.terms,
    rewards: options.rewards,
    publications: options.publications,
    discounts: discounts.data!,
    stories: stories.data!,
    offers: offers.data!,
    invites: invites.data!,
    nextExpiry: first
      ? {
          date: first.expires_at,
          fils: parts.data!.filter(({ expires_at }) => expires_at === first.expires_at).reduce((sum, part) => sum + part.available_fils, 0),
        }
      : null,
    thisMonth: dubaiMonth(Date.now()),
  };
}
