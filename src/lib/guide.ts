import { formatDate } from "./dates";
import { formatAed, formatPercent, type MoneyRules } from "./money";
import { REWARD_TIERS, rewardProgress, type Reward } from "./rewards";
import type { StoryStatus } from "./supabase/types";

export type GuidePage =
  | "home" | "publications" | "compare" | "planner" | "stories" | "story" | "new_story" | "rewards"
  | "topup" | "transactions" | "statement" | "receipt" | "notifications" | "account";

export type GuideData = {
  name: string;
  companyName: string;
  hasToppedUp: boolean;
  wallet: { ready_fils: number; held_fils: number; expiring_fils: number; next_expiry: string | null };
  rules: MoneyRules;
  /** The discount of the next 5 requests. */
  discounts: number[];
  rewards: Reward[];
  prices: number[];
  stories: { status: StoryStatus; ended_by: string | null; next_choice: string | null }[];
  unread: number;
};

/** The first steps of a new client, from real data. Null once all are done. */
export function welcomeSteps({ name, companyName, hasToppedUp, stories }: GuideData) {
  const steps = [
    {
      label: "Complete your details",
      href: "/account",
      // "My company" is what the database fills in when the name is missing.
      isDone: Boolean(name.trim() && companyName.trim()) && companyName.trim().toLowerCase() !== "my company",
    },
    { label: "Top up", href: "/topup", isDone: hasToppedUp },
    { label: "Request your first story", href: "/planner", isDone: stories.some(({ status }) => status !== "draft") },
  ];
  return steps.every(({ isDone }) => isDone) ? null : steps;
}

const stories = (count: number) => `${count} ${count === 1 ? "story" : "stories"}`;

/** One short tip for a page. Always from the client's own numbers. */
export function guideTip(page: GuidePage, data: GuideData): string {
  const { wallet, rules, discounts, rewards, prices, unread } = data;
  const ready = formatAed(wallet.ready_fils);
  const count = (...statuses: StoryStatus[]) => data.stories.filter(({ status }) => statuses.includes(status)).length;
  const drafts = count("draft");
  const running = count("requested", "pitching", "secured");
  const toChoose = data.stories.filter((story) => story.ended_by === "outlet" && !story.next_choice).length;
  const affordable = prices.filter((price) => price - Math.floor((price * discounts[0]) / 10_000) <= wallet.ready_fils).length;
  const firstDiscount = discounts.findIndex((bps) => bps > 0);

  switch (page) {
    case "home":
      if (toChoose) return `${stories(toChoose)} didn't get published. Open My stories and choose what to do next.`;
      if (wallet.expiring_fils > 0 && wallet.next_expiry)
        return `${formatAed(wallet.expiring_fils)} of your credit expires soon, starting on ${formatDate(wallet.next_expiry)}. Use it for a story first.`;
      if (drafts) return `You have ${drafts} ${drafts === 1 ? "draft" : "drafts"} waiting in My stories.`;
      return affordable
        ? `Your ${ready} covers a story in ${affordable} of our ${prices.length} publications.`
        : `You have ${ready} ready to spend. Top up to request a story.`;
    case "publications":
    case "compare":
      if (firstDiscount === 0) return `Your ${formatPercent(discounts[0])} discount is already taken off the prices here.`;
      return affordable
        ? `You can afford ${affordable} of our ${prices.length} publications with ${ready}.`
        : `You have ${ready} ready to spend. A top-up opens these publications for you.`;
    case "planner":
      return wallet.ready_fils > 0
        ? `Your budget can be up to ${ready}. That is what you have ready to spend.`
        : "You need credit before you can plan. Your credit stays yours until your story is live.";
    case "new_story":
      if (firstDiscount === 0) return `This story gets ${formatPercent(discounts[0])} off, because you requested several.`;
      if (firstDiscount > 0)
        return `Request ${stories(firstDiscount)} now, and the next one gets ${formatPercent(discounts[firstDiscount])} off.`;
      return `You have ${ready} ready to spend.`;
    case "stories":
      if (toChoose) return `${stories(toChoose)} didn't get published. Open it and choose what to do next.`;
      if (drafts) return `${drafts === 1 ? "1 draft is" : `${drafts} drafts are`} not sent yet. Open one to finish it.`;
      return running
        ? `${stories(running)} on the way, with ${formatAed(wallet.held_fils)} on hold. It is only charged when a story is live.`
        : `You have ${stories(count("live"))} live and none on the way.`;
    case "story":
      return wallet.held_fils > 0
        ? `You have ${formatAed(wallet.held_fils)} on hold for all your stories. It is only charged when a story is live.`
        : "You have nothing on hold now. A new story only takes credit when it is live.";
    case "rewards": {
      const { current, next, missing } = rewardProgress(rewards);
      if (next) return `${formatAed(missing)} more on live stories brings you to ${REWARD_TIERS[next.tier]}.`;
      return current ? `You are on ${REWARD_TIERS[current.tier]}, the highest tier.` : "Live stories bring you rewards.";
    }
    case "topup":
      if (!data.hasToppedUp) return `Your first top-up starts at ${formatAed(rules.first_topup_min_fils)}.`;
      return rules.bonus_1_bps > 0
        ? `You have ${ready}. From ${formatAed(rules.bonus_1_from_fils)} you get ${formatPercent(rules.bonus_1_bps)} extra as bonus.`
        : `You have ${ready} ready to spend.`;
    case "transactions":
      return wallet.expiring_fils > 0 && wallet.next_expiry
        ? `${formatAed(wallet.expiring_fils)} expires soon, starting on ${formatDate(wallet.next_expiry)}.`
        : `None of your credit expires in the next ${rules.expiry_warning_days} days.`;
    case "statement":
      return `Your balance now is ${formatAed(wallet.ready_fils + wallet.held_fils)}, with ${formatAed(wallet.held_fils)} of it on hold.`;
    case "receipt":
      return `You have ${ready} ready to spend. All your top-ups are on the Transactions page.`;
    case "notifications":
      return unread ? `You have ${unread} unread. The newest one is on top.` : "You have read everything.";
    case "account":
      return "You can turn me off here at any time. Everything else keeps working.";
  }
}
