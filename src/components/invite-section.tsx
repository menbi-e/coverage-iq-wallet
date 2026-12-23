import { AmountRow } from "@/components/amount-row";
import { CopyLink } from "@/components/copy-link";
import { getT } from "@/lib/i18n/server";
import { appUrl } from "@/lib/app-url";
import { type MoneyRules } from "@/lib/money";
import type { Database } from "@/lib/supabase/types";

type Invites = Database["public"]["Functions"]["my_invites"]["Returns"][number];

/** The personal invite link and what it brought. Never says who signed up. */
export async function InviteSection({ invites, rules }: { invites: Invites; rules: MoneyRules }) {
  const t = await getT();
  const { invite_code: code, joined, rewards_this_year: rewarded, own_invite: own } = invites;
  const { referral_max_per_year: max } = rules;
  const isOn = rules.referral_reward_fils > 0;
  const amounts = { reward: t.aed(rules.referral_reward_fils), min: t.aed(rules.referral_min_topup_fils) };
  if (!isOn && joined === 0) return null;

  return (
    <section id="invite">
      <h2 className="text-2xl">{t("Invite another company")}</h2>
      {isOn && own === "waiting" && (
        <p className="mt-4 max-w-2xl border border-accent bg-white p-4">
          {t(
            "You came with an invite. If your company is new to us and your first top-up is {min} or more, you get {reward} of bonus credit.",
            amounts,
          )}
        </p>
      )}
      {isOn ? (
        <>
          <p className="mt-4 max-w-2xl text-muted">
            {t(
              max > 0
                ? "When a new client signs up with your link and their first top-up is {min} or more, you both get {reward} of bonus credit."
                : "When a new client signs up with your link and their first top-up is {min} or more, they get {reward} of bonus credit.",
              amounts,
            )}
          </p>
          <div className="mt-6">
            <CopyLink label={t("Your personal link")} href={`${appUrl()}/signup?ref=${code}`} />
          </div>
        </>
      ) : (
        <p className="mt-4 text-muted">{t("There are no invite rewards at the moment.")}</p>
      )}
      <dl className="mt-6 max-w-xl">
        <AmountRow label={t("Signed up with your link")} value={String(joined)} />
        <AmountRow
          label={t("Your rewards in the last 12 months")}
          value={max > 0 ? t("{done} of {max}", { done: rewarded, max }) : String(rewarded)}
        />
      </dl>
      {isOn && (
        <p className="mt-4 max-w-2xl text-sm text-muted">
          {t("It only counts for companies that were never a client, and not for your own. Bonus credit can't be paid out as cash. If that first top-up is paid back, unused rewards are removed from both. We don't show you who signed up, and we don't show them your details.")}
        </p>
      )}
    </section>
  );
}
