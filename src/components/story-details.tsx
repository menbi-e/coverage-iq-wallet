import type { ReactNode } from "react";
import { AmountRow } from "@/components/amount-row";
import { getT } from "@/lib/i18n/server";
import { linkHost } from "@/lib/form";
import { REWARD_TIERS } from "@/lib/rewards";
import { discountLabel, INCLUDED_ITEMS, type Story } from "@/lib/stories";

const MONEY_LABEL = { live: "Charged", cancelled: "Returned in full" } as const;

/** The parts of a requested story that clients and admins both see. */
export async function StoryDetails({ story }: { story: Story }) {
  const t = await getT();
  const moneyLabel =
    story.status === "live" || story.status === "cancelled" ? t(MONEY_LABEL[story.status]) : t("On hold");

  return (
    <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
      <section>
        <h2 className="text-2xl">{t("The story")}</h2>
        <p className="mt-4 wrap-anywhere whitespace-pre-line"><bdi>{story.description}</bdi></p>
        {story.included_item && (
          <p className="mt-4 text-muted">{t(INCLUDED_ITEMS[story.included_item])}</p>
        )}
        {story.files_url && <OutsideLink href={story.files_url}>{t("Open the files")}</OutsideLink>}
      </section>
      {story.price_fils !== null && (
        <section>
          <h2 className="text-2xl">{t("Price")}</h2>
          <dl className="mt-4">
            <AmountRow label={story.publication_name ?? t("Price")} value={t.aed(story.price_fils)} />
            {Boolean(story.discount_fils) && (
              <AmountRow
                label={discountLabel(story, t)}
                value={t.signedAed(-(story.discount_fils ?? 0))}
              />
            )}
            {story.free_feature_tier && (
              <AmountRow
                label={t("Free feature ({tier})", { tier: t(REWARD_TIERS[story.free_feature_tier]) })}
                value={t.signedAed(-story.price_fils)}
              />
            )}
            <AmountRow strong label={moneyLabel} value={t.aed(story.charge_fils ?? 0)} />
            {story.refunded_fils > 0 && (
              <>
                <AmountRow label={t("Refunded")} value={t.aed(story.refunded_fils)} />
                <AmountRow
                  strong
                  label={t("Charged after refund")}
                  value={t.aed((story.charge_fils ?? 0) - story.refunded_fils)}
                />
              </>
            )}
          </dl>
          {story.price_reason && (
            <p className="mt-4 break-words text-muted">{t.rich("Price set by the agency: {reason}", { reason: <bdi>{story.price_reason}</bdi> })}</p>
          )}
        </section>
      )}
    </div>
  );
}

export async function OutsideLink({ href, children }: { href: string; children: ReactNode }) {
  const t = await getT();
  // The database only takes web links. This also covers anything older.
  if (!/^https?:\/\//i.test(href)) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="mt-2 inline-flex min-h-11 items-center font-semibold break-all underline underline-offset-4 hover:text-accent"
    >
      <span>
        {children} (<bdi>{linkHost(href)}</bdi>)
      </span><span className="sr-only">{t(", opens in a new tab")}</span>
    </a>
  );
}
