import type { Metadata } from "next";
import { ButtonLink } from "@/components/button";
import { requireClient } from "@/lib/auth";
import { formatAed } from "@/lib/money";
import { featureName, readyFeatures, REWARD_TIERS, rewardProgress, tierPerks, type Reward } from "@/lib/rewards";

export const metadata: Metadata = { title: "Rewards" };

export default async function RewardsPage() {
  const { supabase, profile } = await requireClient();
  const { data: rewards, error } = await supabase.rpc("client_rewards", {
    p_company_id: profile.company.id,
  });
  if (error) throw new Error(`Could not load rewards: ${error.message}`);
  const { spent, current, next, missing, percent } = rewardProgress(rewards);
  const ready = readyFeatures(rewards);

  return (
    <div className="flex flex-col gap-12">
      <h1 className="text-4xl sm:text-5xl">Rewards</h1>

      <section className="bg-black-area p-6 text-paper sm:p-10">
        <h2 className="font-sans text-base font-semibold tracking-normal">Your tier</h2>
        <p className="mt-4 font-heading text-5xl font-semibold tracking-tight sm:text-7xl">
          {current ? REWARD_TIERS[current.tier] : "No tier yet"}
        </p>
        <p className="mt-4 text-paper/75">{formatAed(spent)} spent on live stories</p>
        {next && (
          <>
            <div
              role="progressbar"
              aria-label={`Progress to ${REWARD_TIERS[next.tier]}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className="mt-8 h-3 border border-paper/40"
            >
              <div className="h-full bg-accent" style={{ width: `${percent}%` }} />
            </div>
            <div className="mt-2 flex justify-between gap-4 text-sm text-paper/75">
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
      </section>

      {ready.length > 0 && (
        <section>
          <h2 className="text-2xl">Ready to use</h2>
          <ul className="mt-6 grid gap-6 md:grid-cols-2">
            {ready.map((reward) => (
              <li key={reward.feature} className="flex flex-col gap-3 border border-accent bg-white p-6">
                <h3 className="text-xl">{reward.name}</h3>
                <p className="text-muted">
                  For {reward.feature === "business" ? "Business or trade" : "Digital"} publications up to{" "}
                  {formatAed(reward.max_price_fils)}. It costs you 0 AED.
                </p>
                <ButtonLink href="/stories/new?free=1" className="mt-auto">
                  Use it for a story
                </ButtonLink>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="text-2xl">All tiers</h2>
        <ul className="mt-6 grid gap-px border border-line bg-line md:grid-cols-3">
          {rewards.map((reward) => (
            <li key={reward.tier} className="bg-paper p-6">
              <p className={`text-sm font-semibold ${reward.is_reached ? "text-ok" : "text-muted"}`}>
                {reward.is_reached ? "Reached" : "Not reached"}
              </p>
              <h3 className="mt-2 text-2xl">{REWARD_TIERS[reward.tier]}</h3>
              <p className="text-muted">From {formatAed(reward.from_fils)}</p>
              <ul className="mt-4 border-t border-line">
                {tierPerks(reward).map((perk) => (
                  <li key={perk} className="border-b border-line py-3">
                    {perk}
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-sm text-muted">{perkStatus(reward)}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="max-w-2xl">
        <h2 className="text-2xl">How it works</h2>
        <p className="mt-4 text-muted">
          Only what you pay for live stories counts. Refunds lower your progress, and free features
          don&apos;t count. Each free feature is given once. If you drop below a tier, unused ones wait
          until you reach it again. Used ones are never taken back.
        </p>
      </section>
    </div>
  );
}

function perkStatus(reward: Reward): string {
  const { used, available, given, is_reached: isReached, tier } = reward;
  const left = Math.max(given - used, 0);
  return [
    used > 0 && `${featureName(reward, used)} used.`,
    available > 0 && `${featureName(reward, available)} ready to use.`,
    !isReached && left > 0 && `${featureName(reward, left)} locked until you reach ${REWARD_TIERS[tier]}.`,
    isReached && reward.has_priority && "We pitch your stories first.",
  ]
    .filter(Boolean)
    .join(" ");
}
