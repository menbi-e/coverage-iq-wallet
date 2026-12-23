import { formatAed } from "@/lib/money";
import { REWARD_TIERS, rewardProgress, type Reward } from "@/lib/rewards";

/** The bar to the next tier, and what is still missing. */
export function RewardProgress({ rewards, dark = false }: { rewards: Reward[]; dark?: boolean }) {
  const { next, missing, percent } = rewardProgress(rewards);
  return (
    <>
      {next && (
        <>
          <div
            role="progressbar"
            aria-label={`Progress to ${REWARD_TIERS[next.tier]}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className={`mt-8 h-3 border ${dark ? "border-paper/40" : "border-ink/50"}`}
          >
            <div className="h-full bg-accent" style={{ width: `${percent}%` }} />
          </div>
          <div className={`mt-2 flex justify-between gap-4 text-sm ${dark ? "text-paper/75" : "text-muted"}`}>
            <span>{percent}%</span>
            <span>
              {REWARD_TIERS[next.tier]} at {formatAed(next.from_fils)}
            </span>
          </div>
        </>
      )}
      <p className="mt-6 text-lg font-semibold">
        {next
          ? `Spend another ${formatAed(missing)} to reach ${REWARD_TIERS[next.tier]}.`
          : "You have reached the highest tier."}
      </p>
    </>
  );
}
