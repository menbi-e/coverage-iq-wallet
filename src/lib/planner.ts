import type { Phrase, T } from "./i18n";
import { quoteStory, type Publication } from "./stories";

/** The database allows at most this many too (request_plan). */
export const MAX_PLAN_STORIES = 5;
const BEST_MATCH_STORIES = 3;

type PlanGoal = {
  label: Phrase;
  /** Which publications fit, in plain words. Shown to the client. */
  rule: Phrase;
  fits: (publication: Publication) => boolean;
  /** Lower comes first. */
  order: (publication: Publication) => number;
  reason: (publication: Publication, t: T) => string;
};

const has = (list: string[], ...words: string[]) =>
  list.some((item) => words.includes(item.trim().toLowerCase()));
const inKsa = (publication: Publication) => has(publication.markets, "ksa", "saudi arabia", "saudi");
const isArabic = (publication: Publication) => has(publication.languages, "arabic");
const TIER_ORDER = { tier_1: 0, business: 1, digital: 2 };


export const GOALS = {
  launch: {
    label: "Launch a product",
    rule: "Every publication fits. The fastest ones come first.",
    fits: () => true,
    order: (publication) => publication.turnaround_days,
    reason: (publication, t) => t.n("launch_days", publication.turnaround_days),
  },
  trust: {
    label: "Build trust",
    rule: "Tier 1 national and business publications fit. Tier 1 comes first.",
    fits: ({ tier }) => tier !== "digital",
    order: ({ tier }) => TIER_ORDER[tier],
    reason: ({ tier }, t) =>
      t(
        tier === "tier_1"
          ? "A national name that people already know."
          : "Read by people in business, like partners and buyers.",
      ),
  },
  arabic: {
    label: "Reach Arabic readers",
    rule: "Only publications in Arabic fit. Tier 1 comes first.",
    fits: isArabic,
    order: ({ tier }) => TIER_ORDER[tier],
    reason: ({ languages }, t) =>
      t(languages.length > 1 ? "Publishes in Arabic and in another language." : "Publishes in Arabic."),
  },
  investors: {
    label: "Reach investors",
    rule: "Only publications that cover finance or startups fit. Business ones come first.",
    fits: ({ sectors }) => has(sectors, "finance", "startups"),
    order: ({ tier }) => (tier === "business" ? 0 : 1),
    reason: ({ sectors }, t) =>
      t(
        has(sectors, "finance")
          ? "Covers finance, a subject investors follow."
          : "Covers startups, a subject investors follow.",
      ),
  },
  ksa: {
    label: "Grow in KSA",
    rule: "Only publications for Saudi Arabia fit. Those just for Saudi Arabia come first.",
    fits: inKsa,
    order: ({ markets }) => markets.length,
    reason: ({ markets }, t) =>
      t(markets.length > 1 ? "Reaches readers in Saudi Arabia and beyond." : "Made for readers in Saudi Arabia."),
  },
} satisfies Record<string, PlanGoal>;

export type GoalKey = keyof typeof GOALS;

export const isGoal = (value: unknown): value is GoalKey =>
  typeof value === "string" && Object.hasOwn(GOALS, value);

/** One plain reason, only from what we know about the publication. */
export function planReason(publication: Publication, goalKey: GoalKey, sector: string, t: T): string {
  const goal: PlanGoal = GOALS[goalKey];
  const covers =
    sector && publication.sectors.includes(sector) ? ` ${t("It covers {sector}.", { sector: t.seed(sector) })}` : "";
  return (
    (goal.fits(publication)
      ? goal.reason(publication, t)
      : t('You picked this one yourself. It doesn\'t match "{goal}".', { goal: t(goal.label) })) + covers
  );
}

/**
 * What a set of publications costs together. The discount can start at a later
 * request, so the cheapest one is requested first and it counts for the others.
 */
export function pricePlan(publications: Publication[], discounts: number[]) {
  const lines = [...publications]
    .sort((a, b) => a.price_fils - b.price_fils || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    .map((publication, index) => ({
      publication,
      ...quoteStory(publication.price_fils, discounts[index] ?? 0),
    }));
  const sum = (key: "priceFils" | "discountFils" | "chargeFils") =>
    lines.reduce((total, line) => total + line[key], 0);
  return { lines, priceFils: sum("priceFils"), discountFils: sum("discountFils"), chargeFils: sum("chargeFils") };
}

export type Mix = { name: Phrase; text: Phrase; max: number; publications: Publication[] };

/**
 * Up to 3 different mixes within the budget. The same choices always give the
 * same mixes. PLAN_RULES says the same in words; keep them together.
 */
export function suggestMixes(
  publications: Publication[],
  { goal: goalKey, sector, budgetFils }: { goal: GoalKey; sector: string; budgetFils: number },
  discounts: number[],
): { mixes: Mix[]; ignoredSector: boolean } {
  const goal: PlanGoal = GOALS[goalKey];
  const fitting = publications.filter((publication) => publication.is_active && goal.fits(publication));
  const inSector = sector ? fitting.filter(({ sectors }) => sectors.includes(sector)) : fitting;
  const ranked = (inSector.length ? inSector : fitting).sort(
    (a, b) => goal.order(a) - goal.order(b) || a.price_fils - b.price_fils || a.name.localeCompare(b.name),
  );

  const isAffordable = (list: Publication[]) => pricePlan(list, discounts).chargeFils <= budgetFils;
  /** Goes down the list and keeps each one that still fits in the budget. */
  const take = (list: Publication[], max: number) =>
    list.reduce<Publication[]>(
      (taken, next) => (taken.length < max && isAffordable([...taken, next]) ? [...taken, next] : taken),
      [],
    );
  const byPrice = [...ranked].sort((a, b) => a.price_fils - b.price_fils || a.name.localeCompare(b.name));

  const mixes: Mix[] = [
    {
      name: "Best match",
      text: "The first ones on the list, up to {max} stories.",
      max: BEST_MATCH_STORIES,
      publications: take(ranked, BEST_MATCH_STORIES),
    },
    {
      name: "Most stories",
      text: "As many as fit, up to {max} stories.",
      max: MAX_PLAN_STORIES,
      publications: take(byPrice, MAX_PLAN_STORIES),
    },
    {
      name: "One big story",
      text: "The highest priced one that fits. It leaves the most room for later.",
      max: 1,
      publications: take([...byPrice].reverse(), 1),
    },
  ];
  const seen = new Set<string>();
  return {
    ignoredSector: Boolean(sector) && fitting.length > 0 && inSector.length === 0,
    mixes: mixes.filter(({ publications: list }) => {
      const key = list.map(({ id }) => id).sort().join();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    }),
  };
}

/** How suggestions are chosen, for the page. */
export const planRules = (goalKey: GoalKey): Phrase[] => [
  GOALS[goalKey].rule,
  "If you choose a sector, only publications that cover it are used. If none does, we say so and leave the sector out.",
  "With the same rank, the lower price comes first.",
  "We make up to 3 mixes that fit your budget: the best match, the most stories, and one big story. Mixes that would be the same are shown once.",
  "Prices are the normal ones. Any discount for several stories is already taken off. We request the lowest price first, so the discount counts for the higher ones.",
  "Promo codes and free features are for one story at a time. Use them on the page of a single request.",
];

export type PlanStory = { id: string; publicationId: string; title: string; description: string };

/** Problems per box, like {"title-<id>": "..."}. Checked in the browser and on the server. */
export function checkPlanTexts(stories: PlanStory[]): Record<string, Phrase> {
  const errors: Record<string, Phrase> = {};
  for (const { id, title, description } of stories) {
    if (!title.trim()) errors[`title-${id}`] = "Please enter a title.";
    else if (title.trim().length > 100) errors[`title-${id}`] = "Please use 100 characters or fewer.";
    if (!description.trim()) errors[`description-${id}`] = "Please describe your story in a few words.";
    else if (description.trim().length > 1000) errors[`description-${id}`] = "Please use 1,000 characters or fewer.";
  }
  return errors;
}

/** Why this plan can't be sent, or null. The database checks the same. */
export function planMoneyProblem(chargeFils: number, budgetFils: number, readyFils: number, t: T): string | null {
  if (chargeFils > readyFils)
    return t("This costs {amount} more than you have ready to spend. Remove or swap a story.", {
      amount: t.aed(chargeFils - readyFils),
    });
  if (chargeFils > budgetFils)
    return t("This is {amount} over your budget. Remove or swap a story, or change your budget above.", {
      amount: t.aed(chargeFils - budgetFils),
    });
  return null;
}
