import { TIERS } from "./stories";
import type { Database, PublicationTier } from "./supabase/types";

export type BadgeCounts = Database["public"]["Functions"]["my_badges"]["Returns"][number];

const MANY = 5;
const STREAK = 3;

const months = (count: number) => `${count} ${count === 1 ? "month" : "months"} in a row`;

/** Every badge, with what is still needed for the locked ones. */
export function badges(counts: BadgeCounts) {
  const missing = (Object.keys(TIERS) as PublicationTier[]).filter(
    (tier) => !counts.publication_tiers.includes(tier),
  );
  return [
    {
      title: "First story live",
      isEarned: counts.live_stories >= 1,
      earned: "Your first story went live.",
      how: "Get your first story live.",
    },
    {
      title: `${MANY} stories live`,
      isEarned: counts.live_stories >= MANY,
      earned: `You have ${counts.live_stories} live stories.`,
      how: `Get ${MANY} stories live. You have ${counts.live_stories}.`,
    },
    {
      title: "Every type of publication",
      isEarned: missing.length === 0,
      earned: `You were in all of them: ${Object.values(TIERS).join(", ")}.`,
      how: `Get a story live in each type. Still missing: ${missing.map((tier) => TIERS[tier]).join(", ")}.`,
    },
    {
      title: months(STREAK),
      isEarned: counts.best_streak >= STREAK,
      earned: `Your best is ${months(counts.best_streak)} with a live story.`,
      how: `Have a live story ${months(STREAK)}. Your best so far is ${counts.best_streak}.`,
    },
  ];
}

/** The streak that is running now, in words. */
export function streakText({ streak }: BadgeCounts): string {
  return streak > 0
    ? `${months(streak)} with a live story. Get one live every month to keep it going.`
    : "No streak yet. Get a story live this month to start one.";
}
