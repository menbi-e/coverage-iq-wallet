import { formatAed, formatPercent, type MoneyRules } from "./money";
import type { Database, NotificationKind, PublicationTier, StoryStatus } from "./supabase/types";

type Tables = Database["public"]["Tables"];
export type Story = Tables["stories"]["Row"];
export type Publication = Tables["publications"]["Row"];
export type StoryTerms = Database["public"]["Functions"]["my_story_terms"]["Returns"][number];

export type PromoCheck = { code: string; bps: number; problem: string | null };

export const TIERS: Record<PublicationTier, string> = {
  tier_1: "Tier 1 national",
  business: "Business or trade",
  digital: "Digital",
};

export const STEPS = ["requested", "pitching", "secured", "live"] as const;

export const STATUS_LABELS: Record<StoryStatus, string> = {
  draft: "Draft",
  requested: "Requested",
  pitching: "Pitching",
  secured: "Secured",
  live: "Live",
  cancelled: "Cancelled",
};

export const INCLUDED_ITEMS = { press_release: "Press release", bio: "Bio" } as const;

export const isTier = (value: unknown): value is PublicationTier =>
  typeof value === "string" && Object.hasOwn(TIERS, value);

export const isStatus = (value: unknown): value is StoryStatus =>
  typeof value === "string" && Object.hasOwn(STATUS_LABELS, value);

export function statusLabel(story: Pick<Story, "status" | "ended_by">): string {
  return story.ended_by === "outlet" ? "Not published" : STATUS_LABELS[story.status];
}

/** The database works this out again and refuses a request that doesn't match. */
export function quoteStory(priceFils: number, discountBps: number) {
  const discountFils = Math.floor((priceFils * discountBps) / 10_000);
  return { priceFils, discountFils, chargeFils: priceFils - discountFils };
}

export function discountWhy(discountBps: number, rules: MoneyRules): string {
  return `${formatPercent(discountBps)} off because you requested ${rules.volume_discount_from_placement} or more stories in ${rules.volume_discount_window_days} days`;
}

/** For a price list: "Discount (10%, code EID10)". */
export function discountLabel(
  story: Pick<Story, "discount_bps" | "discount_reason" | "promo_code">,
): string {
  const why = story.discount_reason === "promo" ? `code ${story.promo_code}` : "for requesting several stories";
  return `Discount (${formatPercent(story.discount_bps ?? 0)}, ${why})`;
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
export function whatHappensNext(story: Story): string {
  const outlet = story.publication_name ?? "the publication";
  const amount = formatAed(story.charge_fils ?? 0);
  const isFree = story.free_feature_tier !== null;
  switch (story.status) {
    case "draft":
      return "This is a draft. Nothing is on hold. Finish it when you're ready.";
    case "requested":
      return `We're preparing your story for ${outlet}. You can still cancel. ${isFree ? "It's a free feature, so it costs 0 AED." : "No credit is taken until your story is live."}`;
    case "pitching":
      return `We're talking to ${outlet}. It usually takes about ${story.turnaround_days} days from your request.`;
    case "secured":
      return `${outlet} has agreed to run your story. We'll add the link here when it's live. ${isFree ? "It's a free feature, so it costs 0 AED." : "You are charged only then."}`;
    case "live":
      if (isFree) return "Your story is live. It was a free feature, so nothing was charged.";
      return `Your story is live. ${amount} was charged.${
        story.refunded_fils ? ` ${formatAed(story.refunded_fils)} of it was refunded to your balance.` : ""
      }`;
    case "cancelled": {
      const returned = isFree
        ? "You can use your free feature again."
        : `The full ${amount} went back to your balance.`;
      if (story.ended_by === "client") return `You cancelled this request. ${returned}`;
      if (story.ended_by === "agency") return `The agency cancelled this request. ${returned}`;
      return `${outlet} didn't publish this story. ${returned}${
        story.next_choice ? "" : " Choose what to do next below."
      }`;
    }
  }
}

export function notificationText(
  kind: Exclude<NotificationKind, "nudge">,
  outlet: string,
  amountFils: number | null,
  isFree = false,
): { title: string; text: string } {
  const amount = formatAed(amountFils ?? 0);
  const returned = isFree ? "You can use your free feature again." : `${amount} went back to your balance.`;
  switch (kind) {
    case "requested":
      return { title: "Story requested", text: isFree ? `We'll pitch your free feature to ${outlet}. It costs 0 AED.` : `${amount} is on hold for ${outlet}. It hasn't been charged.` };
    case "pitching":
      return { title: "We started pitching", text: `We're talking to ${outlet} about your story.` };
    case "secured":
      return { title: "Story secured", text: `${outlet} has agreed to run your story. Nothing is charged until it's live.` };
    case "live":
      return { title: "Your story is live", text: `${outlet} published your story. ${isFree ? "It was a free feature, so nothing was charged." : `${amount} was charged.`}` };
    case "cancelled_by_client":
      return { title: "Request cancelled", text: `You cancelled your request for ${outlet}. ${returned}` };
    case "cancelled_by_agency":
      return { title: "The agency cancelled a request", text: `Your request for ${outlet} was cancelled. ${returned}` };
    case "not_published":
      return { title: "Story not published", text: `${outlet} didn't publish your story. ${returned} Choose what to do next.` };
    case "refund_handled":
      return { title: "Refund request answered", text: `The agency answered your refund request for ${outlet}.` };
    case "logged_hold":
      return { title: "The agency added a story for you", text: `${amount} is on hold for ${outlet}. It hasn't been charged.` };
    case "logged_live":
      return { title: "The agency added a live story for you", text: `Your story in ${outlet} is live. ${amount} was charged.` };
    case "story_refunded":
      return { title: "Story refunded", text: `${amount} for ${outlet} went back to your balance.` };
    case "credit_added":
      return { title: "Credit added", text: `The agency added ${amount} to your balance.` };
    case "credit_removed":
      return { title: "Credit removed", text: `The agency removed ${amount} from your balance.` };
    case "refund_declined":
      return { title: "Refund request declined", text: `The agency declined your refund request for ${outlet}. The credit is still yours to spend.` };
    case "refund_paid":
      return { title: "Refund sent", text: `${amount}, including VAT, is on its way to the card you paid with.` };
    case "referral_reward":
      return { title: "Invite reward added", text: `${amount} of bonus credit was added to your balance.` };
    case "referral_removed":
      return { title: "Invite reward removed", text: `${amount} of unused bonus credit was removed, because the invite no longer counts.` };
    case "refund_failed":
      return { title: "Refund didn't go through", text: `${amount} is back in your balance. The agency will look at it again.` };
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

const PROBLEMS: Record<string, string> = {
  plan_over_balance: "You don't have enough credit ready to spend for this plan.",
  plan_over_budget: "This plan is over your budget.",
  plan_already_sent: "These requests were already sent. You find them in My stories.",
  invalid_plan: "Something in this plan isn't right. Please choose a mix again.",
  invalid_results: "Please check the reach and its source. A reach needs a source.",
  publication_unavailable: "This publication isn't available any more. Please choose another one.",
  nothing_included_left: "You have none of those left. Please choose another option.",
  price_changed: "The price has just changed. Please check the new amount and try again.",
  too_late_to_cancel: "We've already started working on this story, so it can't be cancelled here. Please contact your agency.",
  already_chosen: "You've already chosen what to do with this story.",
  only_bonus: "This story was paid with bonus credit only, which can't be refunded.",
  wrong_step: "This story has already moved on. Please check where it is now.",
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
  free_feature_unavailable: "You have no free feature ready for this publication. Please untick it and try again.",
  too_many_tries: "Too many tries. Please wait a few minutes and try again.",
  promo_not_found: "We don't know this code. Please check the spelling.",
  promo_not_started: "This code doesn't work yet. Please try again when the offer starts.",
  promo_ended: "This code has ended.",
  promo_used_up: "This code has been used up.",
  promo_used_by_you: "You have already used this code as often as allowed.",
  code_taken: "There is already a promo code with this name.",
  code_is_fixed: "The code itself can't be changed. Please make a new one.",
  promo_already_over: "This end time has already passed.",
  promo_too_high: "This is above the highest discount allowed in Rules.",
  invalid_promo: "Something in this promo code isn't right. Please check every field.",
  unknown_word: "There is a word between { and } that can't be filled in here.",
  invalid_nudge: "Please check the title and message.",
  story_not_found: "We can't find that story.",
};

export function storyProblem(message: string): string {
  if (PROBLEMS[message]) return PROBLEMS[message];
  console.error("Story action failed", message);
  return "Something went wrong and nothing was changed. Please try again.";
}
