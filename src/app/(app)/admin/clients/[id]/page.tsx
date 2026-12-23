import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AmountRow } from "@/components/amount-row";
import { ButtonLink } from "@/components/button";
import { Notice } from "@/components/form";
import { Pager, readPage } from "@/components/pager";
import { StoryList } from "@/components/story-list";
import { TextLink } from "@/components/text-link";
import { TransactionList } from "@/components/transaction-list";
import { requireAdmin } from "@/lib/auth";
import { getClientCredit } from "@/lib/client-credit";
import { formatDate } from "@/lib/dates";
import { readyFeatures, REWARD_TIERS, rewardProgress } from "@/lib/rewards";
import { EN } from "@/lib/i18n";
import { formatAed, receiptName } from "@/lib/money";
import { queryOwnStories, toListItem } from "@/lib/own-stories";
import { queryTransactions } from "@/lib/transactions-query";
import type { Database } from "@/lib/supabase/types";
import { isUuid } from "@/lib/uuid";

export const metadata: Metadata = { title: "Client" };

const PAGE_SIZE = 25;

export default async function ClientPage({ params, searchParams }: PageProps<"/admin/clients/[id]">) {
  const { supabase } = await requireAdmin();
  const [{ id }, { saved, page: pageText }] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const page = readPage(pageText);

  const [company, credit, stories, transactions, rewards, invite] = await Promise.all([
    supabase
      .from("profiles")
      .select("full_name, email, created_at, company:companies!inner(name)")
      .eq("company_id", id)
      .eq("role", "client")
      .limit(1)
      .maybeSingle(),
    getClientCredit(supabase, id),
    queryOwnStories(supabase, id).limit(10),
    queryTransactions(supabase, id).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    supabase.rpc("client_rewards", { p_company_id: id }),
    supabase
      .from("referrals")
      .select("*, inviter:companies!referrals_referrer_company_id_fkey(name)")
      .eq("new_company_id", id)
      .maybeSingle(),
  ]);
  if (invite.error) throw new Error(`Could not load invite: ${invite.error.message}`);
  if (company.error) throw new Error(`Could not load client: ${company.error.message}`);
  if (!company.data) notFound();
  if (stories.error) throw new Error(`Could not load stories: ${stories.error.message}`);
  if (rewards.error) throw new Error(`Could not load rewards: ${rewards.error.message}`);
  // PGRST103: a page after the last one.
  if (transactions.error && transactions.error.code !== "PGRST103")
    throw new Error(`Could not load transactions: ${transactions.error.message}`);
  const client = company.data;
  const { spent, current } = rewardProgress(rewards.data);
  const free = readyFeatures(rewards.data, EN);
  const history = transactions.data ?? [];

  return (
    <div className="flex flex-col gap-12">
      {saved && <Notice tone="success">Saved. The client has been notified.</Notice>}
      <div>
        <TextLink href="/admin/clients">All clients</TextLink>
        <h1 className="mt-4 text-4xl break-words sm:text-5xl">{client.company.name}</h1>
        <p className="mt-4 break-words">
          {client.full_name}, {client.email}
        </p>
        <p className="text-sm text-muted">Joined {formatDate(client.created_at)}</p>
        {invite.data && (
          <p className="text-sm break-words text-muted">
            Invited by {invite.data.inviter.name}. {inviteStatus(invite.data)}
          </p>
        )}
        <div className="mt-6 flex flex-col gap-4 sm:flex-row">
          <ButtonLink href={`/admin/stories/new?client=${id}`}>Log a story</ButtonLink>
          <ButtonLink href={`/admin/clients/${id}/adjust`} variant="outline">
            Add or remove credit
          </ButtonLink>
        </div>
      </div>

      <section>
        <h2 className="text-2xl">Balance</h2>
        <dl className="mt-6 grid gap-px border border-line bg-line md:grid-cols-3">
          {[
            { label: "Ready to spend", fils: credit.ready, paid: credit.readyPaid, bonus: credit.readyBonus },
            { label: "On hold", fils: credit.held, paid: credit.heldPaid, bonus: credit.heldBonus },
          ].map(({ label, fils, paid, bonus }) => (
            <div key={label} className="bg-paper p-6">
              <dt className="font-semibold">{label}</dt>
              <dd className="mt-3 font-heading text-3xl font-semibold break-words">{formatAed(fils)}</dd>
              <dd className="mt-2 text-sm text-muted">
                {formatAed(paid)} paid, {formatAed(bonus)} bonus
              </dd>
            </div>
          ))}
          <div className="bg-paper p-6">
            <dt className="font-semibold">Spent on live stories</dt>
            <dd className="mt-3 font-heading text-3xl font-semibold break-words">{formatAed(spent)}</dd>
            <dd className="mt-2 text-sm text-muted">
              After refunds. {current ? `${REWARD_TIERS[current.tier]} tier` : "No tier yet"}
              {free.length > 0 && `, ${free.map(({ name }) => name).join(" and ")} to use`}.
            </dd>
          </div>
        </dl>
      </section>

      <section>
        <h2 className="text-2xl">Credit by top-up</h2>
        {credit.parts.length > 0 ? (
          <ul className="mt-6 grid gap-6 md:grid-cols-2">
            {credit.parts.map((part) => (
              <li key={part.id} className="border border-line p-6">
                <h3 className="text-lg">
                  {part.kind === "paid" ? "Paid credit" : "Bonus credit"}
                  {part.adjustment_id && (part.is_referral ? ", from an invite" : ", added by the agency")}
                </h3>
                <p className="text-sm text-muted">
                  {part.topup?.receipt_number && `${receiptName(part.topup.receipt_number)}, `}
                  {formatDate(part.created_at)}
                </p>
                <dl className="mt-4">
                  <AmountRow label="Added" value={formatAed(part.original_fils)} />
                  <AmountRow label="Ready to spend" value={formatAed(part.ready_fils)} />
                  <AmountRow label="On hold" value={formatAed(part.held_fils)} />
                  <AmountRow
                    label={part.is_expired ? "Expired" : "Expires"}
                    value={formatDate(part.expires_at)}
                  />
                </dl>
                {part.topup && <TextLink href={`/receipts/${part.topup.id}`}>Receipt</TextLink>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-6 border border-line p-6">No credit yet. It appears here after the first top-up.</p>
        )}
      </section>

      <section>
        <h2 className="text-2xl">Stories</h2>
        {stories.data.length > 0 ? (
          <>
            <div className="mt-6">
              <StoryList basePath="/admin/stories" stories={stories.data.map(toListItem)} />
            </div>
            {(stories.count ?? 0) > stories.data.length && (
              <TextLink href={`/admin/stories?q=${encodeURIComponent(client.company.name)}`}>
                See all {stories.count}
              </TextLink>
            )}
          </>
        ) : (
          <p className="mt-6 border border-line p-6">
            No stories yet. Requests and stories you log appear here.
          </p>
        )}
      </section>

      <section className="flex flex-col gap-6">
        <h2 className="text-2xl">Transactions</h2>
        {history.length > 0 ? (
          <TransactionList transactions={history} />
        ) : (
          <p className="border border-line p-6">{page > 1 ? "Nothing more to show." : "No transactions yet."}</p>
        )}
        <Pager
          path={`/admin/clients/${id}`}
          page={page}
          hasNext={page * PAGE_SIZE < (transactions.count ?? 0)}
          label="Transactions"
        />
      </section>
    </div>
  );
}

const NOT_COUNTED = {
  known_client: "Looks like a client you already had.",
  small_topup: "The first top-up was too small.",
  switched_off: "Invite rewards were switched off.",
  inviter_gone: "The one who invited them is no client any more.",
};

function inviteStatus(invite: Database["public"]["Tables"]["referrals"]["Row"]): string {
  if (invite.status === "waiting") return "No reward yet: it comes with their first top-up.";
  if (invite.not_counted_reason) return `No reward. ${NOT_COUNTED[invite.not_counted_reason]}`;
  if (invite.removed_at) return "The first top-up was paid back, so unused rewards were removed.";
  const amount = formatAed(invite.reward_fils ?? 0);
  return invite.referrer_rewarded
    ? `Both got ${amount}.`
    : `This client got ${amount}. The other one had reached the yearly limit.`;
}
