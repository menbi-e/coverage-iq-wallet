import type { Metadata } from "next";
import { AmountRow } from "@/components/amount-row";
import { EmptyBox } from "@/components/empty-box";
import { Notice } from "@/components/form";
import { TextLink } from "@/components/text-link";
import { requireAdmin } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { mailSettings } from "@/lib/email/send";
import { formatAed } from "@/lib/money";
import { createServiceClient } from "@/lib/supabase/service";
import { TRANSACTION_TYPES } from "@/lib/transactions";

export const metadata: Metadata = { title: "Overview" };

export default async function OverviewPage() {
  const { supabase } = await requireAdmin();
  // Writes down credit that expired in the last hour, so the totals are exact.
  const expired = await createServiceClient()?.rpc("expire_credit");
  if (expired?.error) console.error("Could not expire credit", expired.error.message);

  const [overview, low, latest, todo, settings, giveaways, emails] = await Promise.all([
    supabase.rpc("admin_overview").single(),
    supabase.rpc("clients_running_low"),
    supabase
      .from("transactions")
      .select("*, company:companies!inner(name)")
      .order("id", { ascending: false })
      .limit(8),
    supabase.rpc("stories_needing_action"),
    supabase.from("settings").select("low_balance_fils").single(),
    supabase.rpc("admin_giveaways").single(),
    supabase.rpc("email_health").single(),
  ]);
  for (const { error } of [overview, low, latest, todo, settings, giveaways, emails])
    if (error) throw new Error(`Could not load overview: ${error.message}`);
  const o = overview.data!;
  const given = giveaways.data!;
  const emailProblem = describeEmailProblem(emails.data!);
  const owed = o.owed_paid_fils + o.owed_bonus_fils;
  const lowCount = low.data![0]?.total_count ?? 0;
  const actions = todo.data!.length;

  const cards = [
    {
      label: "Credit loaded",
      value: o.loaded_paid_fils + o.loaded_bonus_fils,
      text: `${formatAed(o.loaded_paid_fils)} paid, ${formatAed(o.loaded_bonus_fils)} bonus`,
    },
    {
      label: "Credit used",
      value: o.used_paid_fils + o.used_bonus_fils,
      text: "Charged for live stories, after refunds",
    },
    { label: "On hold", value: o.held_fils, text: "For stories that aren't live yet, and refunds on their way" },
  ];
  const sums: [string, number][] = [
    ["Paid credit loaded", o.loaded_paid_fils],
    ["Bonus with top-ups", o.loaded_bonus_fils],
    ["Invite rewards", o.referral_fils],
    ["Invite rewards removed", -o.referral_removed_fils],
    ["Added by you", o.added_fils],
    ["Removed by you", -o.removed_fils],
    ["Used for live stories", -(o.used_paid_fils + o.used_bonus_fils)],
    ["Expired", -o.expired_fils],
    ["Paid back in cash, before VAT", -o.cash_paid_fils],
    ["Bonus removed with cash refunds", -o.cash_bonus_fils],
  ];

  return (
    <div className="flex flex-col gap-12">
      <h1 className="text-4xl sm:text-5xl">Overview</h1>

      {actions > 0 && (
        <p className="border border-accent bg-white p-4">
          {actions === 1 ? "1 thing needs" : `${actions} things need`} your action.{" "}
          <TextLink href="/admin/stories">See what to do</TextLink>
        </p>
      )}

      {emailProblem && <Notice tone="warning">{emailProblem}</Notice>}

      <section className="bg-black-area p-6 text-paper sm:p-10">
        <h2 className="font-sans text-base font-semibold tracking-normal">Unused credit we still owe in services</h2>
        <p className="mt-4 font-heading text-5xl font-semibold tracking-tight break-words sm:text-7xl">
          {formatAed(owed)}
        </p>
        <p className="mt-4 text-paper/75">
          {formatAed(o.owed_paid_fils)} paid, {formatAed(o.owed_bonus_fils)} bonus. Includes credit on hold.
        </p>
      </section>

      <dl className="grid gap-px border border-line bg-line md:grid-cols-3">
        {cards.map(({ label, value, text }) => (
          <div key={label} className="bg-paper p-6">
            <dt className="font-semibold">{label}</dt>
            <dd className="mt-3 font-heading text-3xl font-semibold break-words">{formatAed(value)}</dd>
            <dd className="mt-2 text-sm text-muted">{text}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-12 lg:grid-cols-2 lg:gap-16">
        <section>
          <h2 className="text-2xl">How this adds up</h2>
          <p className="mt-2 text-muted">Every number comes from the transaction history.</p>
          <dl className="mt-6">
            {sums.map(([label, fils]) => (
              <AmountRow key={label} label={label} value={formatAed(fils)} />
            ))}
            <AmountRow strong label="Still owed" value={formatAed(sums.reduce((sum, [, fils]) => sum + fils, 0))} />
          </dl>
        </section>
        <section>
          <h2 className="text-2xl">Given away</h2>
          <p className="mt-2 text-muted">Discounts and free features count once a story is live.</p>
          <dl className="mt-6">
            <AmountRow label="Bonus with top-ups" value={formatAed(o.loaded_bonus_fils)} />
            <AmountRow label="Bonus credit added by you" value={formatAed(o.added_fils)} />
            <AmountRow
              label="Invite rewards, without removed ones"
              value={formatAed(o.referral_fils - o.referral_removed_fils)}
            />
            <AmountRow label="Discounts for several stories" value={formatAed(given.volume_discounts_fils)} />
            <AmountRow label="Promo code discounts" value={formatAed(given.promo_discounts_fils)} />
            <AmountRow label={`Free features (${given.free_features})`} value={formatAed(given.free_features_fils)} />
            <AmountRow
              strong
              label="Together"
              value={formatAed(
                o.loaded_bonus_fils +
                  o.added_fils +
                  o.referral_fils -
                  o.referral_removed_fils +
                  given.volume_discounts_fils +
                  given.promo_discounts_fils +
                  given.free_features_fils,
              )}
            />
          </dl>
        </section>
      </div>

      <section>
        <h2 className="text-2xl">Clients running low{lowCount > 0 && ` (${lowCount})`}</h2>
        <p className="mt-2 text-muted">Less than {formatAed(settings.data!.low_balance_fils)} ready to spend.</p>
        {lowCount > 0 ? (
          <ul className="mt-6 border-t border-line">
            {low.data!.map((client) => (
              <li
                key={client.company_id}
                className="flex items-center justify-between gap-6 border-b border-line py-3"
              >
                <span className="min-w-0 break-words">
                  <TextLink href={`/admin/clients/${client.company_id}`}>{client.company_name}</TextLink>
                </span>
                <span className="shrink-0 font-heading text-lg font-semibold">{formatAed(client.ready_fils)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-6 border border-line p-6">Nobody is running low.</p>
        )}
      </section>

      {latest.data!.length > 0 ? (
        <section>
          <h2 className="text-2xl">Latest activity</h2>
          <ul className="mt-6 border-t border-line">
            {latest.data!.map((item) => {
              const { label, sign } = TRANSACTION_TYPES[item.type];
              return (
                <li key={item.id} className="flex items-start justify-between gap-6 border-b border-line py-4">
                  <div className="min-w-0">
                    <TextLink href={`/admin/clients/${item.company_id}`}>{item.company.name}</TextLink>
                    <p className="break-words">
                      {label}
                      {item.description && `, ${item.description}`}
                    </p>
                    <p className="text-sm text-muted">{formatDateTime(item.created_at)}</p>
                  </div>
                  <p className={`shrink-0 pt-2 font-heading text-lg font-semibold ${sign === 1 ? "text-ok" : ""}`}>
                    {sign === 1 ? "+ " : sign === -1 ? "- " : ""}
                    {formatAed(item.amount_fils)}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <EmptyBox title="No activity yet">
          When a client tops up or requests a story, it appears here.
        </EmptyBox>
      )}
    </div>
  );
}

function describeEmailProblem(health: {
  waiting: number;
  not_sent: number;
  connection_error: string | null;
}): string | null {
  if (!mailSettings())
    return "No emails are sent yet. Add SMTP_USER and SMTP_APP_PASSWORD in Vercel. Everything else works.";
  if (health.connection_error)
    return `We can't reach Gmail, so ${health.waiting} ${health.waiting === 1 ? "email is" : "emails are"} waiting. We keep trying. Check the Gmail address and app password in Vercel. Gmail says: ${health.connection_error}`;
  if (health.not_sent)
    return `${health.not_sent} ${health.not_sent === 1 ? "email" : "emails"} could not be sent in the last 7 days. The client still sees everything in the app.`;
  return null;
}
