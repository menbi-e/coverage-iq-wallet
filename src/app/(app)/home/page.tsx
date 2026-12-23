import { ButtonLink } from "@/components/button";
import { NudgeLink } from "@/components/nudge-link";
import { OfferCard } from "@/components/offer-card";
import { RewardProgress } from "@/components/reward-progress";
import { StoryList } from "@/components/story-list";
import { TextLink } from "@/components/text-link";
import { TransactionList } from "@/components/transaction-list";
import { Sila } from "@/components/sila";
import { madeText } from "@/lib/i18n/made";
import { getT, pageTitle } from "@/lib/i18n/server";
import { requireClient } from "@/lib/auth";
import { queryNotifications, showNotifications } from "@/lib/notifications";
import { queryOwnStories, toListItem } from "@/lib/own-stories";
import { REWARD_TIERS, rewardProgress } from "@/lib/rewards";
import { whatBalanceGets } from "@/lib/stories";
import { getStoryOptions } from "@/lib/story-options";
import { queryTransactions } from "@/lib/transactions-query";

export const generateMetadata = pageTitle("Home");

export default async function HomePage() {
  const t = await getT();
  const { supabase, profile } = await requireClient();
  const [{ wallet, rules, publications, rewards }, latest, stories, nudges, offers, news] = await Promise.all([
    getStoryOptions(supabase, profile.company.id),
    queryTransactions(supabase, profile.company.id).limit(5),
    queryOwnStories(supabase, profile.company.id).limit(3),
    supabase.rpc("my_nudges"),
    supabase.rpc("my_offers"),
    queryNotifications(supabase, profile.company.id).limit(3),
  ]);
  if (news.error) throw new Error(`Could not load notifications: ${news.error.message}`);
  if (nudges.error) throw new Error(`Could not load reminders: ${nudges.error.message}`);
  if (offers.error) throw new Error(`Could not load offers: ${offers.error.message}`);
  if (latest.error) throw new Error(`Could not load transactions: ${latest.error.message}`);

  if (stories.error) throw new Error(`Could not load stories: ${stories.error.message}`);

  const { current } = rewardProgress(rewards);
  const notifications = showNotifications(news.data, nudges.data, t);
  const reach = whatBalanceGets(wallet.ready_fils, publications);

  return (
    <div className="flex flex-col gap-10">
      <h1 className="text-4xl break-words sm:text-5xl">{t.rich("Hello, {company}", { company: <bdi>{profile.company.name}</bdi> })}</h1>

      <Sila page="home" />
      {offers.data.map((offer) => (
        <OfferCard key={offer.code} {...offer} />
      ))}
      {nudges.data
        .filter(({ kind }) => kind !== "offer_ending")
        .map((nudge) => (
          <div key={nudge.kind} className="border border-accent bg-white p-4">
            <p className="font-semibold">{madeText(nudge.title, t)}</p>
            <p>{madeText(nudge.body, t)}</p>
            <NudgeLink kind={nudge.kind} />
          </div>
        ))}

      <section className="bg-black-area p-6 text-paper sm:p-10">
        <h2 className="font-sans text-base font-semibold tracking-normal">{t("Ready to spend")}</h2>
        <p className="mt-4 font-heading text-5xl font-semibold tracking-tight break-words sm:text-7xl">
          {t.aed(wallet.ready_fils)}
        </p>
        <dl className="mt-8 grid grid-cols-2 gap-6 border-t border-paper/30 pt-6 sm:max-w-md">
          <div>
            <dt className="text-paper/75">{t("On hold")}</dt>
            <dd className="mt-1 font-heading text-xl font-semibold">{t.aed(wallet.held_fils)}</dd>
          </div>
          <div>
            <dt className="text-paper/75">{t("Total")}</dt>
            <dd className="mt-1 font-heading text-xl font-semibold">
              {t.aed(wallet.ready_fils + wallet.held_fils)}
            </dd>
          </div>
        </dl>
        <ButtonLink href="/topup" className="mt-8 w-full sm:w-auto">
          {t("Top up")}
        </ButtonLink>
        <p className="mt-6 text-paper/75">{t("Your credit stays yours until your story is live.")}</p>
      </section>

      <div className="grid gap-10 lg:grid-cols-2">
        <section className="border border-line p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-x-6">
            <h2 className="text-2xl">{t("Rewards")}</h2>
            <TextLink href="/rewards">{t("See your rewards")}</TextLink>
          </div>
          <p className="mt-2 text-muted">
            {current ? t("You are on the {tier} tier.", { tier: t(REWARD_TIERS[current.tier]) }) : t("You have no tier yet.")}
          </p>
          <RewardProgress rewards={rewards} />
        </section>
        <section className="border border-line p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-x-6">
            <h2 className="text-2xl">{t("Latest notifications")}</h2>
            <TextLink href="/notifications">{t("See all")}</TextLink>
          </div>
          {notifications.length > 0 ? (
            <ul className="mt-4 border-t border-line">
              {notifications.map((item) => (
                <li key={item.id} className="border-b border-line py-4">
                  <h3 className="font-sans text-base font-semibold tracking-normal">
                    {item.title}
                    {!item.read_at && <span className="ms-2 inline-block text-sm text-accent">{t("New")}</span>}
                  </h3>
                  <p className="break-words">{item.text}</p>
                  <p className="text-sm text-muted">{t.date(item.created_at)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-muted">
              {t("Nothing yet. We'll tell you here when a story moves forward.")}
            </p>
          )}
        </section>
      </div>

      {stories.data.length > 0 && (
        <section>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6">
            <h2 className="text-2xl">{t("Latest stories")}</h2>
            <TextLink href="/stories">{t("See all")}</TextLink>
          </div>
          <StoryList stories={stories.data.map(toListItem)} basePath="/stories" />
        </section>
      )}

      {reach.length > 0 && (
        <section className="border border-line p-6 sm:p-10">
          <h2 className="text-2xl">{t("What your balance can get you")}</h2>
          <p className="mt-2 text-muted">{t("For example, one of these:")}</p>
          <ul className="mt-6 grid gap-6 sm:grid-cols-3">
            {reach.map(({ tier, count, cheapest }) => (
              <li key={tier} className="border-t border-line pt-4">
                <p className="font-heading text-4xl font-semibold">{count}</p>
                <p className="mt-1 font-semibold">
                  {t.n(`${tier}_stories`, count)}
                </p>
                <p className="text-sm text-muted">
                  {t.rich("At {amount} each, the price of {outlet}", {
                    amount: t.aed(cheapest.price_fils),
                    outlet: <bdi>{cheapest.name}</bdi>,
                  })}
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-muted">
            {t("Sample prices. Editors always decide what they publish.")}
          </p>
          <ButtonLink href="/publications" variant="outline" className="mt-6 w-full sm:w-auto">
            {t("See publications")}
          </ButtonLink>
        </section>
      )}

      {latest.data.length > 0 ? (
        <section>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6">
            <h2 className="text-2xl">{t("Latest transactions")}</h2>
            <TextLink href="/transactions">{t("See all")}</TextLink>
          </div>
          <TransactionList transactions={latest.data} />
        </section>
      ) : (
        <section className="border border-line p-6 sm:p-10">
          <h2 className="text-2xl">{t("Your wallet is ready")}</h2>
          <p className="mt-4 max-w-xl text-muted">
            {t("You have no credit yet. Your first top-up starts at {amount}. Everything you add or spend will be listed here.", {
              amount: t.aed(rules.first_topup_min_fils),
            })}
          </p>
        </section>
      )}
    </div>
  );
}
