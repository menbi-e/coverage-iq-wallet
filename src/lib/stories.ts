import type { Phrase, T } from "./i18n";
import type { MoneyRules } from "./money";
import type { Database, NotificationKind, PublicationTier, StoryStatus } from "./supabase/types";

type Tables = Database["public"]["Tables"];
export type Story = Tables["stories"]["Row"];
export type Publication = Tables["publications"]["Row"];
export type StoryTerms = Database["public"]["Functions"]["my_story_terms"]["Returns"][number];

export type PromoCheck = { code: string; bps: number; problem: string | null };

export const TIERS: Record<PublicationTier, Phrase> = {
  tier_1: "Tier 1 national",
  business: "Business or trade",
  digital: "Digital",
};

export const STEPS = ["requested", "pitching", "secured", "live"] as const;

export const STATUS_LABELS: Record<StoryStatus, Phrase> = {
  draft: "Draft",
  requested: "Requested",
  pitching: "Pitching",
  secured: "Secured",
  live: "Live",
  cancelled: "Cancelled",
};

export const INCLUDED_ITEMS = {
  press_release: "Uses 1 included press release.",
  bio: "Uses 1 included bio.",
} as const satisfies Record<string, Phrase>;

export const isTier = (value: unknown): value is PublicationTier =>
  typeof value === "string" && Object.hasOwn(TIERS, value);

export const isStatus = (value: unknown): value is StoryStatus =>
  typeof value === "string" && Object.hasOwn(STATUS_LABELS, value);

export function statusLabel(story: Pick<Story, "status" | "ended_by">): Phrase {
  return story.ended_by === "outlet" ? "Not published" : STATUS_LABELS[story.status];
}

/** The database works this out again and refuses a request that doesn't match. */
export function quoteStory(priceFils: number, discountBps: number) {
  const discountFils = Math.floor((priceFils * discountBps) / 10_000);
  return { priceFils, discountFils, chargeFils: priceFils - discountFils };
}

export function discountWhy(discountBps: number, rules: MoneyRules, t: T): string {
  return t.n("volume_discount", rules.volume_discount_window_days, {
    percent: t.percent(discountBps),
    from: rules.volume_discount_from_placement,
  });
}

/** For a price list: "Discount (10%, code EID10)". */
export function discountLabel(
  story: Pick<Story, "discount_bps" | "discount_reason" | "promo_code">,
  t: T,
): string {
  const percent = t.percent(story.discount_bps ?? 0);
  return story.discount_reason === "promo"
    ? t("Discount ({percent}, code {code})", { percent, code: story.promo_code ?? "" })
    : t("Discount ({percent}, for requesting several stories)", { percent });
}

/**
 * Only the better discount counts, never both. With the same discount the code
 * stays unused. The database decides the same way (request_story).
 */
export function betterDiscount(volumeBps: number, promoBps: number) {
  return promoBps > volumeBps
    ? { bps: promoBps, usesPromo: true }
    : { bps: volumeBps, usesPromo: false };
}

/** One plain line for the client about what happens next. */
export function whatHappensNext(story: Story, t: T): string {
  const outlet = story.publication_name ?? t("the publication");
  const amount = t.aed(story.charge_fils ?? 0);
  const isFree = story.free_feature_tier !== null;
  const itIsFree = t("It's a free feature, so it costs 0 AED.");
  switch (story.status) {
    case "draft":
      return t("This is a draft. Nothing is on hold. Finish it when you're ready.");
    case "requested":
      return `${t("We're preparing your story for {outlet}. You can still cancel.", { outlet })} ${
        isFree ? itIsFree : t("No credit is taken until your story is live.")
      }`;
    case "pitching":
      return t.n("pitching_days", story.turnaround_days ?? 0, { outlet });
    case "secured":
      return `${t("{outlet} has agreed to run your story. We'll add the link here when it's live.", { outlet })} ${
        isFree ? itIsFree : t("You are charged only then.")
      }`;
    case "live":
      if (isFree) return t("Your story is live. It was a free feature, so nothing was charged.");
      return [
        t("Your story is live. {amount} was charged.", { amount }),
        story.refunded_fils &&
          t("{amount} of it was refunded to your balance.", { amount: t.aed(story.refunded_fils) }),
      ]
        .filter(Boolean)
        .join(" ");
    case "cancelled": {
      const returned = isFree
        ? t("You can use your free feature again.")
        : t("The full {amount} went back to your balance.", { amount });
      if (story.ended_by === "client") return `${t("You cancelled this request.")} ${returned}`;
      if (story.ended_by === "agency") return `${t("The agency cancelled this request.")} ${returned}`;
      return `${t("{outlet} didn't publish this story.", { outlet })} ${returned}${
        story.next_choice ? "" : ` ${t("Choose what to do next below.")}`
      }`;
    }
  }
}

export function notificationText(
  kind: Exclude<NotificationKind, "nudge">,
  outlet: string,
  amountFils: number | null,
  isFree: boolean,
  t: T,
): { title: string; text: string } {
  const amount = t.aed(amountFils ?? 0);
  const returned = isFree
    ? t("You can use your free feature again.")
    : t("{amount} went back to your balance.", { amount });
  const all = { amount, outlet };
  switch (kind) {
    case "requested":
      return {
        title: t("Story requested"),
        text: isFree
          ? t("We'll pitch your free feature to {outlet}. It costs 0 AED.", all)
          : t("{amount} is on hold for {outlet}. It hasn't been charged.", all),
      };
    case "pitching":
      return { title: t("We started pitching"), text: t("We're talking to {outlet} about your story.", all) };
    case "secured":
      return {
        title: t("Story secured"),
        text: t("{outlet} has agreed to run your story. Nothing is charged until it's live.", all),
      };
    case "live":
      return {
        title: t("Your story is live"),
        text: isFree
          ? t("{outlet} published your story. It was a free feature, so nothing was charged.", all)
          : t("{outlet} published your story. {amount} was charged.", all),
      };
    case "cancelled_by_client":
      return {
        title: t("Request cancelled"),
        text: `${t("You cancelled your request for {outlet}.", all)} ${returned}`,
      };
    case "cancelled_by_agency":
      return {
        title: t("The agency cancelled a request"),
        text: `${t("Your request for {outlet} was cancelled.", all)} ${returned}`,
      };
    case "not_published":
      return {
        title: t("Story not published"),
        text: `${t("{outlet} didn't publish your story.", all)} ${returned} ${t("Choose what to do next.")}`,
      };
    case "refund_handled":
      return {
        title: t("Refund request answered"),
        text: t("The agency answered your refund request for {outlet}.", all),
      };
    case "logged_hold":
      return {
        title: t("The agency added a story for you"),
        text: t("{amount} is on hold for {outlet}. It hasn't been charged.", all),
      };
    case "logged_live":
      return {
        title: t("The agency added a live story for you"),
        text: t("Your story in {outlet} is live. {amount} was charged.", all),
      };
    case "story_refunded":
      return { title: t("Story refunded"), text: t("{amount} for {outlet} went back to your balance.", all) };
    case "credit_added":
      return { title: t("Credit added"), text: t("The agency added {amount} to your balance.", all) };
    case "credit_removed":
      return { title: t("Credit removed"), text: t("The agency removed {amount} from your balance.", all) };
    case "refund_declined":
      return {
        title: t("Refund request declined"),
        text: t("The agency declined your refund request for {outlet}. The credit is still yours to spend.", all),
      };
    case "refund_paid":
      return {
        title: t("Refund sent"),
        text: t("{amount}, including VAT, is on its way to the card you paid with.", all),
      };
    case "referral_reward":
      return {
        title: t("Invite reward added"),
        text: t("{amount} of bonus credit was added to your balance.", all),
      };
    case "referral_removed":
      return {
        title: t("Invite reward removed"),
        text: t("{amount} of unused bonus credit was removed, because the invite no longer counts.", all),
      };
    case "refund_failed":
      return {
        title: t("Refund didn't go through"),
        text: t("{amount} is back in your balance. The agency will look at it again.", all),
      };
  }
}

/** How many stories of each tier a balance covers, from real prices. */
export function whatBalanceGets(readyFils: number, publications: Publication[]) {
  return (Object.keys(TIERS) as PublicationTier[]).flatMap((tier) => {
    const cheapest = publications
      .filter((publication) => publication.tier === tier)
      .sort((a, b) => a.price_fils - b.price_fils)[0];
    const count = cheapest ? Math.floor(readyFils / cheapest.price_fils) : 0;
    return count > 0 ? [{ tier, count, cheapest }] : [];
  });
}

/** What can go wrong for a client. */
const CLIENT_PROBLEMS: Record<string, Phrase> = {
  wrong_step: "This story has already moved on. Please check where it is now.",
  plan_over_balance: "You don't have enough credit ready to spend for this plan.",
  plan_over_budget: "This plan is over your budget.",
  plan_already_sent: "These requests were already sent. You find them in My stories.",
  invalid_plan: "Something in this plan isn't right. Please choose a mix again.",
  publication_unavailable: "This publication isn't available any more. Please choose another one.",
  nothing_included_left: "You have none of those left. Please choose another option.",
  price_changed: "The price has just changed. Please check the new amount and try again.",
  too_late_to_cancel: "We've already started working on this story, so it can't be cancelled here. Please contact your agency.",
  already_chosen: "You've already chosen what to do with this story.",
  only_bonus: "This story was paid with bonus credit only, which can't be refunded.",
  free_feature_unavailable: "You have no free feature ready for this publication. Please untick it and try again.",
  too_many_tries: "Too many tries. Please wait a few minutes and try again.",
  promo_not_found: "We don't know this code. Please check the spelling.",
  promo_not_started: "This code doesn't work yet. Please try again when the offer starts.",
  promo_ended: "This code has ended.",
  promo_used_up: "This code has been used up.",
  promo_used_by_you: "You have already used this code as often as allowed.",
  story_not_found: "We can't find that story.",
};

/** Only admins ever see these. */
const ADMIN_PROBLEMS: Record<string, string> = {
  invalid_results: "Please check the reach and its source. A reach needs a source.",
  live_link_required: "Please paste the full link, starting with https://",
  reason_required: "Please write a reason.",
  already_handled: "This refund request was already answered.",
  not_live: "Only live stories can be refunded.",
  more_than_charged: "This is more than what is left to refund.",
  amount_changed: "The amounts have just changed. Please check the new numbers and try again.",
  not_enough_ready: "The client doesn't have that much ready to spend. Credit on hold can't be removed.",
  not_enough_credit: "The client doesn't have enough credit for this.",
  invalid_amount: "Please enter a valid amount.",
  company_not_found: "We can't find that client.",
  nothing_to_refund: "There is no unused paid credit left to refund for this story.",
  no_payment_to_refund: "This credit has no Stripe payment behind it, so it can't be paid back here.",
  name_taken: "There is already a publication with this name.",
  nothing_changed: "Nothing is different, so there is nothing to save.",
  rules_changed_meanwhile: "Someone else just changed the rules. Please reload the page and try again.",
  invalid_rules: "These rules don't fit together. Please check the numbers.",
  code_taken: "There is already a promo code with this name.",
  code_is_fixed: "The code itself can't be changed. Please make a new one.",
  promo_already_over: "This end time has already passed.",
  promo_too_high: "This is above the highest discount allowed in Rules.",
  invalid_promo: "Something in this promo code isn't right. Please check every field.",
  unknown_word: "There is a word between { and } that can't be filled in here.",
  invalid_nudge: "Please check the title and message.",
};

const UNKNOWN: Phrase = "Something went wrong and nothing was changed. Please try again.";

export function storyProblem(message: string): string {
  return ADMIN_PROBLEMS[message] ?? clientProblem(message);
}

export function clientProblem(message: string): Phrase {
  if (CLIENT_PROBLEMS[message]) return CLIENT_PROBLEMS[message];
  console.error("Story action failed", message);
  return UNKNOWN;
}
