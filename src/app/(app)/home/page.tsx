import type { Metadata } from "next";
import { ButtonLink } from "@/components/button";
import { NudgeLink } from "@/components/nudge-link";
import { OfferCard } from "@/components/offer-card";
import { StoryList } from "@/components/story-list";
import { TextLink } from "@/components/text-link";
import { TransactionList } from "@/components/transaction-list";
import { requireClient } from "@/lib/auth";
import { formatAed } from "@/lib/money";
import { queryOwnStories, toListItem } from "@/lib/own-stories";
import { TIERS, whatBalanceGets } from "@/lib/stories";
import { getStoryOptions } from "@/lib/story-options";
import { queryTransactions } from "@/lib/transactions-query";

export const metadata: Metadata = { title: "Home" };

export default async function HomePage() {
  const { supabase, profile } = await requireClient();
  const [{ wallet, rules, publications }, latest, stories, nudges, offers] = await Promise.all([
    getStoryOptions(supabase, profile.company.id),
    queryTransactions(supabase, profile.company.id).limit(5),
    queryOwnStories(supabase, profile.company.id).limit(3),
    supabase.rpc("my_nudges"),
    supabase.rpc("my_offers"),
  ]);
  if (nudges.error) throw new Error(`Could not load reminders: ${nudges.error.message}`);
  if (offers.error) throw new Error(`Could not load offers: ${offers.error.message}`);
  if (latest.error) throw new Error(`Could not load transactions: ${latest.error.message}`);

  if (stories.error) throw new Error(`Could not load stories: ${stories.error.message}`);

  const reach = whatBalanceGets(wallet.ready_fils, publications);

  return (
    <div className="flex flex-col gap-10">
      <h1 className="text-4xl break-words sm:text-5xl">Hello, {profile.company.name}</h1>

      {offers.data.map((offer) => (
        <OfferCard key={offer.code} {...offer} />
      ))}
      {nudges.data
        .filter(({ kind }) => kind !== "offer_ending")
        .map((nudge) => (
          <div key={nudge.kind} className="border border-accent bg-white p-4">
            <p className="font-semibold">{nudge.title}</p>
            <p>{nudge.body}</p>
            <NudgeLink kind={nudge.kind} />
          </div>
        ))}

      <section className="bg-black-area p-6 text-paper sm:p-10">
        <h2 className="font-sans text-base font-semibold tracking-normal">Ready to spend</h2>
        <p className="mt-4 font-heading text-5xl font-semibold tracking-tight break-words sm:text-7xl">
          {formatAed(wallet.ready_fils)}
        </p>
        <dl className="mt-8 grid grid-cols-2 gap-6 border-t border-paper/30 pt-6 sm:max-w-md">
          <div>
            <dt className="text-paper/75">On hold</dt>
            <dd className="mt-1 font-heading text-xl font-semibold">{formatAed(wallet.held_fils)}</dd>
          </div>
          <div>
            <dt className="text-paper/75">Total</dt>
            <dd className="mt-1 font-heading text-xl font-semibold">
              {formatAed(wallet.ready_fils + wallet.held_fils)}
            </dd>
          </div>
        </dl>
        <ButtonLink href="/topup" className="mt-8 w-full sm:w-auto">
          Top up
        </ButtonLink>
        <p className="mt-6 text-paper/75">Your credit stays yours until your story is live.</p>
      </section>

      {stories.data.length > 0 && (
        <section>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6">
            <h2 className="text-2xl">Latest stories</h2>
            <TextLink href="/stories">See all</TextLink>
          </div>
          <StoryList stories={stories.data.map(toListItem)} basePath="/stories" />
        </section>
      )}

      {reach.length > 0 && (
        <section className="border border-line p-6 sm:p-10">
          <h2 className="text-2xl">What your balance can get you</h2>
          <p className="mt-2 text-muted">For example, one of these:</p>
          <ul className="mt-6 grid gap-6 sm:grid-cols-3">
            {reach.map(({ tier, count, cheapest }) => (
              <li key={tier} className="border-t border-line pt-4">
                <p className="font-heading text-4xl font-semibold">{count}</p>
                <p className="mt-1 font-semibold">
                  {TIERS[tier]} {count === 1 ? "story" : "stories"}
                </p>
                <p className="text-sm text-muted">
                  At {formatAed(cheapest.price_fils)} each, the price of {cheapest.name}
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-muted">
            Sample prices. Editors always decide what they publish.
          </p>
          <ButtonLink href="/publications" variant="outline" className="mt-6 w-full sm:w-auto">
            See publications
          </ButtonLink>
        </section>
      )}

      {latest.data.length > 0 ? (
        <section>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6">
            <h2 className="text-2xl">Latest transactions</h2>
            <TextLink href="/transactions">See all</TextLink>
          </div>
          <TransactionList transactions={latest.data} />
        </section>
      ) : (
        <section className="border border-line p-6 sm:p-10">
          <h2 className="text-2xl">Your wallet is ready</h2>
          <p className="mt-4 max-w-xl text-muted">
            You have no credit yet. Your first top-up starts at{" "}
            {formatAed(rules.first_topup_min_fils)}. Everything you add or spend will be listed here.
          </p>
        </section>
      )}
    </div>
  );
}
