import { AmountRow } from "@/components/amount-row";
import { CopyLink } from "@/components/copy-link";
import { appUrl } from "@/lib/app-url";
import { formatAed, type MoneyRules } from "@/lib/money";
import type { Database } from "@/lib/supabase/types";

type Invites = Database["public"]["Functions"]["my_invites"]["Returns"][number];

/** The personal invite link and what it brought. Never says who signed up. */
export function InviteSection({ invites, rules }: { invites: Invites; rules: MoneyRules }) {
  const { invite_code: code, joined, rewards_this_year: rewarded, own_invite: own } = invites;
  const { referral_max_per_year: max } = rules;
  const isOn = rules.referral_reward_fils > 0;
  const reward = formatAed(rules.referral_reward_fils);
  const minimum = formatAed(rules.referral_min_topup_fils);
  if (!isOn && joined === 0) return null;

  return (
    <section>
      <h2 className="text-2xl">Invite another company</h2>
      {isOn && own === "waiting" && (
        <p className="mt-4 max-w-2xl border border-accent bg-white p-4">
          You came with an invite. If your company is new to us and your first top-up is {minimum} or more,
          you get {reward} of bonus credit.
        </p>
      )}
      {isOn ? (
        <>
          <p className="mt-4 max-w-2xl text-muted">
            {max > 0
              ? `When a new client signs up with your link and their first top-up is ${minimum} or more, you both get ${reward} of bonus credit.`
              : `When a new client signs up with your link and their first top-up is ${minimum} or more, they get ${reward} of bonus credit.`}
          </p>
          <div className="mt-6">
            <CopyLink label="Your personal link" href={`${appUrl()}/signup?ref=${code}`} />
          </div>
        </>
      ) : (
        <p className="mt-4 text-muted">There are no invite rewards at the moment.</p>
      )}
      <dl className="mt-6 max-w-xl">
        <AmountRow label="Signed up with your link" value={String(joined)} />
        <AmountRow
          label="Your rewards in the last 12 months"
          value={max > 0 ? `${rewarded} of ${max}` : String(rewarded)}
        />
      </dl>
      {isOn && (
        <p className="mt-4 max-w-2xl text-sm text-muted">
          It only counts for companies that were never a client, and not for your own. Bonus credit
          can&apos;t be paid out as cash. If that first top-up is paid back, unused rewards are removed from
          both. We don&apos;t show you who signed up, and we don&apos;t show them your details.
        </p>
      )}
    </section>
  );
}
