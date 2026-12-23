import type { Metadata } from "next";
import { ButtonLink } from "@/components/button";
import { Notice } from "@/components/form";
import { TextLink } from "@/components/text-link";
import { TransactionList } from "@/components/transaction-list";
import { requireClient } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { formatAed } from "@/lib/money";
import { queryTransactions } from "@/lib/transactions-query";
import { getWallet } from "@/lib/wallet";

export const metadata: Metadata = { title: "Home" };

export default async function HomePage() {
  const { supabase, profile } = await requireClient();
  const [{ wallet, rules }, latest] = await Promise.all([
    getWallet(supabase),
    queryTransactions(supabase, profile.company.id).limit(5),
  ]);
  if (latest.error) throw new Error(`Could not load transactions: ${latest.error.message}`);

  const isLow = !wallet.is_first_topup && wallet.ready_fils < rules.low_balance_fils;

  return (
    <div className="flex flex-col gap-10">
      <h1 className="text-4xl break-words sm:text-5xl">Hello, {profile.company.name}</h1>

      {wallet.expiring_fils > 0 && wallet.next_expiry && (
        <Notice tone="warning">
          {formatAed(wallet.expiring_fils)} of your credit expires soon, starting on{" "}
          {formatDate(wallet.next_expiry)}. Use it before then to keep it.
        </Notice>
      )}
      {isLow && (
        <Notice tone="warning">
          Your balance is low. You have less than {formatAed(rules.low_balance_fils)} ready to spend.
        </Notice>
      )}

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
