import type { T } from "./i18n";
import { TIERS } from "./stories";
import type { Database, PublicationTier } from "./supabase/types";

export type BadgeCounts = Database["public"]["Functions"]["my_badges"]["Returns"][number];

const MANY = 5;
const STREAK = 3;

/** Every badge, with what is still needed for the locked ones. */
export function badges(counts: BadgeCounts, t: T) {
  const tiers = Object.keys(TIERS) as PublicationTier[];
  const missing = tiers.filter((tier) => !counts.publication_tiers.includes(tier));
  const names = (list: PublicationTier[]) => t.list(list.map((tier) => t(TIERS[tier])));
  return [
    {
      title: t("First story live"),
      isEarned: counts.live_stories >= 1,
      earned: t("Your first story went live."),
      how: t("Get your first story live."),
    },
    {
      title: t.n("stories_live", MANY),
      isEarned: counts.live_stories >= MANY,
      earned: t.n("you_have_live", counts.live_stories),
      how: t.n("get_live", MANY, { now: counts.live_stories }),
    },
    {
      title: t("Every type of publication"),
      isEarned: missing.length === 0,
      earned: t("You were in all of them: {types}.", { types: names(tiers) }),
      how: t("Get a story live in each type. Still missing: {types}.", { types: names(missing) }),
    },
    {
      title: t.n("months_in_a_row", STREAK),
      isEarned: counts.best_streak >= STREAK,
      earned: t.n("best_streak", counts.best_streak),
      how: t.n("get_streak", STREAK, { best: counts.best_streak }),
    },
  ];
}

/** The streak that is running now, in words. */
export function streakText({ streak }: BadgeCounts, t: T): string {
  return streak > 0
    ? t.n("streak_running", streak)
    : t("No streak yet. Get a story live this month to start one.");
}
