import { ButtonLink } from "@/components/button";
import { InviteSection } from "@/components/invite-section";
import { RewardProgress } from "@/components/reward-progress";
import { Sila } from "@/components/sila";
import type { T } from "@/lib/i18n";
import { getT, pageTitle } from "@/lib/i18n/server";
import { requireClient } from "@/lib/auth";
import { badges, streakText } from "@/lib/badges";
import { featureName, readyFeatures, REWARD_TIERS, rewardProgress, tierPerks, type Reward } from "@/lib/rewards";

export const generateMetadata = pageTitle("Rewards");

export default async function RewardsPage() {
  const t = await getT();
  const { supabase, profile } = await requireClient();
  const [rewards, counts, invites, rules] = await Promise.all([
    supabase.rpc("client_rewards", { p_company_id: profile.company.id }),
    supabase.rpc("my_badges").single(),
    supabase.rpc("my_invites").single(),
    supabase.from("settings").select("*").single(),
  ]);
  for (const { error } of [rewards, counts, invites, rules])
    if (error) throw new Error(`Could not load rewards: ${error.message}`);
  const { spent, current } = rewardProgress(rewards.data!);
  const ready = readyFeatures(rewards.data!, t);

  return (
    <div className="flex flex-col gap-12">
      <h1 className="text-4xl sm:text-5xl">{t("Rewards")}</h1>
      <Sila page="rewards" />

      <section className="bg-black-area p-6 text-paper sm:p-10">
        <h2 className="font-sans text-base font-semibold tracking-normal">{t("Your tier")}</h2>
        <p className="mt-4 font-heading text-5xl font-semibold tracking-tight sm:text-7xl">
          {current ? t(REWARD_TIERS[current.tier]) : t("No tier yet")}
        </p>
        <p className="mt-4 text-paper/75">{t("{amount} spent on live stories", { amount: t.aed(spent) })}</p>
        <RewardProgress rewards={rewards.data!} dark />
      </section>

      {ready.length > 0 && (
        <section>
          <h2 className="text-2xl">{t("Ready to use")}</h2>
          <ul className="mt-6 grid gap-6 md:grid-cols-2">
            {ready.map((reward) => (
              <li key={reward.feature} className="flex flex-col gap-3 border border-accent bg-white p-6">
                <h3 className="text-xl">{reward.name}</h3>
                <p className="text-muted">
                  {t(
                    reward.feature === "business"
                      ? "For Business or trade publications up to {amount}. It costs you 0 AED."
                      : "For Digital publications up to {amount}. It costs you 0 AED.",
                    { amount: t.aed(reward.max_price_fils) },
                  )}
                </p>
                <ButtonLink href="/stories/new?free=1" className="mt-auto">
                  {t("Use it for a story")}
                </ButtonLink>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="text-2xl">{t("All tiers")}</h2>
        <ul className="mt-6 grid gap-px border border-line bg-line md:grid-cols-3">
          {rewards.data!.map((reward) => (
            <li key={reward.tier} className="bg-paper p-6">
              <p className={`text-sm font-semibold ${reward.is_reached ? "text-ok" : "text-muted"}`}>
                {reward.is_reached ? t("Reached") : t("Not reached")}
              </p>
              <h3 className="mt-2 text-2xl">{t(REWARD_TIERS[reward.tier])}</h3>
              <p className="text-muted">{t("From {amount}", { amount: t.aed(reward.from_fils) })}</p>
              <ul className="mt-4 border-t border-line">
                {tierPerks(reward, t).map((perk) => (
                  <li key={perk} className="border-b border-line py-3">
                    {perk}
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-sm text-muted">{perkStatus(reward, t)}</p>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="text-2xl">{t("Badges")}</h2>
        <p className="mt-2 text-muted">{t("For fun, from your live stories. They don't give credit.")}</p>
        <div className="mt-6 border border-line bg-white p-6">
          <h3 className="text-xl">{t("Your streak")}</h3>
          <p className="mt-2">{streakText(counts.data!, t)}</p>
        </div>
        <ul className="mt-6 grid gap-px border border-line bg-line sm:grid-cols-2">
          {badges(counts.data!, t).map(({ title, isEarned, earned, how }) => (
            <li key={title} className="bg-paper p-6">
              <p className={`text-sm font-semibold ${isEarned ? "text-ok" : "text-muted"}`}>
                {isEarned ? t("Earned") : t("Locked")}
              </p>
              <h3 className="mt-2 text-xl">{title}</h3>
              <p className="mt-2 text-muted">{isEarned ? earned : t("How to earn it: {how}", { how })}</p>
            </li>
          ))}
        </ul>
      </section>

      <InviteSection invites={invites.data!} rules={rules.data!} />

      <section className="max-w-2xl">
        <h2 className="text-2xl">{t("How tiers work")}</h2>
        <p className="mt-4 text-muted">
          {t("Only what you pay for live stories counts. Refunds lower your progress, and free features don't count. Each free feature is given once. If you drop below a tier, unused ones wait until you reach it again. Used ones are never taken back.")}
        </p>
      </section>
    </div>
  );
}

function perkStatus(reward: Reward, t: T): string {
  const { used, available, given, is_reached: isReached, tier } = reward;
  const left = Math.max(given - used, 0);
  return [
    used > 0 && t("{features} used.", { features: featureName(reward, used, t) }),
    available > 0 && t("{features} ready to use.", { features: featureName(reward, available, t) }),
    !isReached && left > 0 && t("{features} locked until you reach {tier}.", {
        features: featureName(reward, left, t),
        tier: t(REWARD_TIERS[tier]),
      }),
    isReached && reward.has_priority && t("We pitch your stories first."),
  ]
    .filter(Boolean)
    .join(" ");
}
