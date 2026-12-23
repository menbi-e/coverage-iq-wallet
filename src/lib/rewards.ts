import { formatAed } from "./money";
import type { Publication } from "./stories";
import type { Database, RewardTier } from "./supabase/types";

export type Reward = Database["public"]["Functions"]["client_rewards"]["Returns"][number];

export const REWARD_TIERS: Record<RewardTier, string> = {
  silver: "Silver",
  gold: "Gold",
  platinum: "Platinum",
};

/** "2 free digital features" */
export const featureName = ({ feature }: Pick<Reward, "feature">, count: number) =>
  `${count} free ${feature} ${count === 1 ? "feature" : "features"}`;

/** What can be used now, with the same features of different tiers together. */
export const readyFeatures = (rewards: Reward[]) =>
  (["digital", "business"] as const).flatMap((feature) => {
    const ready = rewards.filter((reward) => reward.feature === feature && reward.available > 0);
    if (!ready.length) return [];
    const count = ready.reduce((sum, { available }) => sum + available, 0);
    return [{ feature, name: featureName({ feature }, count), max_price_fils: ready[0].max_price_fils }];
  });

/** The highest tier reached, the next one, and how much is missing. */
export function rewardProgress(rewards: Reward[]) {
  const next = rewards.find(({ is_reached }) => !is_reached);
  const spent = rewards[0]?.progress_fils ?? 0;
  return {
    spent,
    current: rewards.findLast(({ is_reached }) => is_reached),
    next,
    missing: next ? next.from_fils - spent : 0,
    // Rounded down, so the bar is never full too early.
    percent: next ? Math.floor((spent * 100) / next.from_fils) : 100,
  };
}

/** Can a free feature pay for this publication now? The database checks again. */
export const canUseFreeFeature = (
  rewards: Reward[],
  publication: Pick<Publication, "tier" | "price_fils"> | undefined,
) =>
  Boolean(publication) &&
  rewards.some(
    (reward) =>
      reward.available > 0 &&
      reward.feature === publication?.tier &&
      publication.price_fils <= reward.max_price_fils,
  );

/** What a tier gives, in words. */
export function tierPerks(reward: Reward): string[] {
  return [
    ...(reward.given > 0
      ? [`${featureName(reward, reward.given)}, worth up to ${formatAed(reward.max_price_fils)}${reward.given > 1 ? " each" : ""}`]
      : []),
    ...(reward.has_priority ? ["Priority pitching"] : []),
  ];
}
