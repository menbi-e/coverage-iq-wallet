import type { Phrase, T } from "./i18n";
import type { MoneyRules } from "./money";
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
  const steps: { label: Phrase; next: Phrase; href: string; isDone: boolean }[] = [
    {
      label: "Complete your details",
      next: "Next: complete your details.",
      href: "/account",
      // "My company" is what the database fills in when the name is missing.
      isDone: Boolean(name.trim() && companyName.trim()) && companyName.trim().toLowerCase() !== "my company",
    },
    { label: "Top up", next: "Next: top up.", href: "/topup", isDone: hasToppedUp },
    {
      label: "Request your first story",
      next: "Next: request your first story.",
      href: "/planner",
      isDone: stories.some(({ status }) => status !== "draft"),
    },
  ];
  return steps.every(({ isDone }) => isDone) ? null : steps;
}

/** One short tip for a page. Always from the client's own numbers. */
export function guideTip(page: GuidePage, data: GuideData, t: T): string {
  const { wallet, rules, discounts, rewards, prices, unread } = data;
  const ready = t.aed(wallet.ready_fils);
  const held = t.aed(wallet.held_fils);
  const count = (...statuses: StoryStatus[]) => data.stories.filter(({ status }) => statuses.includes(status)).length;
  const drafts = count("draft");
  const running = count("requested", "pitching", "secured");
  const toChoose = data.stories.filter((story) => story.ended_by === "outlet" && !story.next_choice).length;
  const affordable = prices.filter((price) => price - Math.floor((price * discounts[0]) / 10_000) <= wallet.ready_fils).length;
  const firstDiscount = discounts.findIndex((bps) => bps > 0);
  const percent = t.percent(discounts[Math.max(firstDiscount, 0)]);
  const expiring = wallet.expiring_fils > 0 &&
    wallet.next_expiry && { amount: t.aed(wallet.expiring_fils), date: t.date(wallet.next_expiry) };

  switch (page) {
    case "home":
      if (toChoose) return t.n("home_not_published", toChoose);
      if (expiring)
        return t("{amount} of your credit expires soon, starting on {date}. Use it for a story first.", expiring);
      if (drafts) return t.n("home_drafts", drafts);
      return affordable
        ? t.n("covers_publications", affordable, { ready, all: prices.length })
        : t("You have {ready} ready to spend. Top up to request a story.", { ready });
    case "publications":
    case "compare":
      if (firstDiscount === 0) return t("Your {percent} discount is already taken off the prices here.", { percent });
      return affordable
        ? t.n("can_afford", affordable, { ready, all: prices.length })
        : t("You have {ready} ready to spend. A top-up opens these publications for you.", { ready });
    case "planner":
      return wallet.ready_fils > 0
        ? t("Your budget can be up to {ready}. That is what you have ready to spend.", { ready })
        : t("You need credit before you can plan. Your credit stays yours until your story is live.");
    case "new_story":
      if (firstDiscount === 0) return t("This story gets {percent} off, because you requested several.", { percent });
      if (firstDiscount > 0) return t.n("next_discount", firstDiscount, { percent });
      return t("You have {ready} ready to spend.", { ready });
    case "stories":
      if (toChoose) return t.n("stories_not_published", toChoose);
      if (drafts) return t.n("stories_drafts", drafts);
      return running ? t.n("stories_running", running, { held }) : t.n("stories_live_only", count("live"));
    case "story":
      return wallet.held_fils > 0
        ? t("You have {held} on hold for all your stories. It is only charged when a story is live.", { held })
        : t("You have nothing on hold now. A new story only takes credit when it is live.");
    case "rewards": {
      const { current, next, missing } = rewardProgress(rewards);
      if (next)
        return t("{amount} more on live stories brings you to {tier}.", {
          amount: t.aed(missing),
          tier: t(REWARD_TIERS[next.tier]),
        });
      return current
        ? t("You are on {tier}, the highest tier.", { tier: t(REWARD_TIERS[current.tier]) })
        : t("Live stories bring you rewards.");
    }
    case "topup":
      if (!data.hasToppedUp)
        return t("Your first top-up starts at {amount}.", { amount: t.aed(rules.first_topup_min_fils) });
      return rules.bonus_1_bps > 0
        ? t("You have {ready}. From {amount} you get {percent} extra as bonus.", {
            ready,
            amount: t.aed(rules.bonus_1_from_fils),
            percent: t.percent(rules.bonus_1_bps),
          })
        : t("You have {ready} ready to spend.", { ready });
    case "transactions":
      return expiring
        ? t("{amount} expires soon, starting on {date}.", expiring)
        : t.n("nothing_expires", rules.expiry_warning_days);
    case "statement":
      return t("Your balance now is {total}, with {held} of it on hold.", {
        total: t.aed(wallet.ready_fils + wallet.held_fils),
        held,
      });
    case "receipt":
      return t("You have {ready} ready to spend. All your top-ups are on the Transactions page.", { ready });
    case "notifications":
      return unread ? t.n("guide_unread", unread) : t("You have read everything.");
    case "account":
      return t("You can turn me off here at any time. Everything else keeps working.");
  }
}
