import { getT } from "@/lib/i18n/server";
import { REWARD_TIERS, rewardProgress, type Reward } from "@/lib/rewards";

/** The bar to the next tier, and what is still missing. */
export async function RewardProgress({ rewards, dark = false }: { rewards: Reward[]; dark?: boolean }) {
  const t = await getT();
  const { next, missing, percent } = rewardProgress(rewards);
  return (
    <>
      {next && (
        <>
          <div
            role="progressbar"
            aria-label={t("Progress to {tier}", { tier: t(REWARD_TIERS[next.tier]) })}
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
              {t("{tier} at {amount}", { tier: t(REWARD_TIERS[next.tier]), amount: t.aed(next.from_fils) })}
            </span>
          </div>
        </>
      )}
      <p className="mt-6 text-lg font-semibold">
        {next
          ? t("Spend another {amount} to reach {tier}.", {
              amount: t.aed(missing),
              tier: t(REWARD_TIERS[next.tier]),
            })
          : t("You have reached the highest tier.")}
      </p>
    </>
  );
}
