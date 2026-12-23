import { formatAed, formatPercent, type MoneyRules } from "./money";
import type { Database, NotificationKind, PublicationTier, StoryStatus } from "./supabase/types";

type Tables = Database["public"]["Tables"];
export type Story = Tables["stories"]["Row"];
export type Publication = Tables["publications"]["Row"];
export type StoryTerms = Database["public"]["Functions"]["my_story_terms"]["Returns"][number];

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

/** One plain line for the client about what happens next. */
export function whatHappensNext(story: Story): string {
  const outlet = story.publication_name ?? "the publication";
  const amount = formatAed(story.charge_fils ?? 0);
  switch (story.status) {
    case "draft":
      return "This is a draft. Nothing is on hold. Finish it when you're ready.";
    case "requested":
      return `We're preparing your story for ${outlet}. You can still cancel. No credit is taken until your story is live.`;
    case "pitching":
      return `We're talking to ${outlet}. It usually takes about ${story.turnaround_days} days from your request.`;
    case "secured":
      return `${outlet} has agreed to run your story. We'll add the link here when it's live. You are charged only then.`;
    case "live":
      return `Your story is live. ${amount} was charged.`;
    case "cancelled":
      if (story.ended_by === "client")
        return `You cancelled this request. The full ${amount} went back to your balance.`;
      if (story.ended_by === "agency")
        return `The agency cancelled this request. The full ${amount} went back to your balance.`;
      return `${outlet} didn't publish this story. The full ${amount} went back to your balance.${
        story.next_choice ? "" : " Choose what to do next below."
      }`;
  }
}

export function notificationText(
  kind: NotificationKind,
  outlet: string,
  amountFils: number | null,
): { title: string; text: string } {
  const amount = formatAed(amountFils ?? 0);
  switch (kind) {
    case "requested":
      return { title: "Story requested", text: `${amount} is on hold for ${outlet}. It hasn't been charged.` };
    case "pitching":
      return { title: "We started pitching", text: `We're talking to ${outlet} about your story.` };
    case "secured":
      return { title: "Story secured", text: `${outlet} has agreed to run your story. Nothing is charged until it's live.` };
    case "live":
      return { title: "Your story is live", text: `${outlet} published your story. ${amount} was charged.` };
    case "cancelled_by_client":
      return { title: "Request cancelled", text: `${amount} for ${outlet} went back to your balance.` };
    case "cancelled_by_agency":
      return { title: "The agency cancelled a request", text: `${amount} for ${outlet} went back to your balance.` };
    case "not_published":
      return { title: "Story not published", text: `${outlet} didn't publish your story. ${amount} went back to your balance. Choose what to do next.` };
    case "refund_handled":
      return { title: "Refund request answered", text: `The agency answered your refund request for ${outlet}.` };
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
  publication_unavailable: "This publication isn't available any more. Please choose another one.",
  nothing_included_left: "You have none of those left. Please choose another option.",
  price_changed: "The price has just changed. Please check the new amount and try again.",
  too_late_to_cancel: "We've already started working on this story, so it can't be cancelled here. Please contact your agency.",
  already_chosen: "You've already chosen what to do with this story.",
  only_bonus: "This story was paid with bonus credit only, which can't be refunded.",
  wrong_step: "This story has already moved on. Please check where it is now.",
  live_link_required: "Please paste the full link, starting with https://",
  reason_required: "Please write a reason.",
  already_handled: "This refund request is already closed.",
  story_not_found: "We can't find that story.",
};

export function storyProblem(message: string): string {
  if (PROBLEMS[message]) return PROBLEMS[message];
  console.error("Story action failed", message);
  return "Something went wrong and nothing was changed. Please try again.";
}
