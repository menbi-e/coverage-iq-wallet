import type { ReactNode } from "react";
import { AmountRow } from "@/components/amount-row";
import { linkHost } from "@/lib/form";
import { formatAed } from "@/lib/money";
import { REWARD_TIERS } from "@/lib/rewards";
import { discountLabel, INCLUDED_ITEMS, type Story } from "@/lib/stories";

const MONEY_LABEL = { live: "Charged", cancelled: "Returned in full" } as const;

/** The parts of a requested story that clients and admins both see. */
export function StoryDetails({ story }: { story: Story }) {
  const moneyLabel =
    story.status === "live" || story.status === "cancelled" ? MONEY_LABEL[story.status] : "On hold";

  return (
    <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
      <section>
        <h2 className="text-2xl">The story</h2>
        <p className="mt-4 wrap-anywhere whitespace-pre-line">{story.description}</p>
        {story.included_item && (
          <p className="mt-4 text-muted">Uses 1 included {INCLUDED_ITEMS[story.included_item].toLowerCase()}.</p>
        )}
        {story.files_url && <OutsideLink href={story.files_url}>Open the files</OutsideLink>}
      </section>
      {story.price_fils !== null && (
        <section>
          <h2 className="text-2xl">Price</h2>
          <dl className="mt-4">
            <AmountRow label={story.publication_name ?? "Price"} value={formatAed(story.price_fils)} />
            {Boolean(story.discount_fils) && (
              <AmountRow
                label={discountLabel(story)}
                value={`- ${formatAed(story.discount_fils ?? 0)}`}
              />
            )}
            {story.free_feature_tier && (
              <AmountRow
                label={`Free feature (${REWARD_TIERS[story.free_feature_tier]})`}
                value={`- ${formatAed(story.price_fils)}`}
              />
            )}
            <AmountRow strong label={moneyLabel} value={formatAed(story.charge_fils ?? 0)} />
            {story.refunded_fils > 0 && (
              <>
                <AmountRow label="Refunded" value={formatAed(story.refunded_fils)} />
                <AmountRow
                  strong
                  label="Charged after refund"
                  value={formatAed((story.charge_fils ?? 0) - story.refunded_fils)}
                />
              </>
            )}
          </dl>
          {story.price_reason && (
            <p className="mt-4 break-words text-muted">Price set by the agency: {story.price_reason}</p>
          )}
        </section>
      )}
    </div>
  );
}

export function OutsideLink({ href, children }: { href: string; children: ReactNode }) {
  // The database only takes web links. This also covers anything older.
  if (!/^https?:\/\//i.test(href)) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="mt-2 inline-flex min-h-11 items-center font-semibold break-all underline underline-offset-4 hover:text-accent"
    >
      {children} ({linkHost(href)})<span className="sr-only">, opens in a new tab</span>
    </a>
  );
}
