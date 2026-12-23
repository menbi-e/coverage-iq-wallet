import { bonusBps, formatAed, formatPercent, parseAed, quoteTopup, type MoneyRules } from "./money";
import { quoteStory } from "./stories";

type Unit = "aed" | "percent" | "count" | "hours" | "days" | "months";

/** Every rule an admin can change here, in the order of the page. */
export const RULE_GROUPS: {
  title: string;
  note?: string;
  rules: { key: Exclude<keyof MoneyRules, "id" | "package_amounts_fils">; label: string; unit: Unit }[];
}[] = [
  {
    title: "Top-up bonus",
    rules: [
      { key: "bonus_1_from_fils", label: "First level starts at (AED)", unit: "aed" },
      { key: "bonus_1_bps", label: "First level bonus (%)", unit: "percent" },
      { key: "bonus_2_from_fils", label: "Second level starts at (AED)", unit: "aed" },
      { key: "bonus_2_bps", label: "Second level bonus (%)", unit: "percent" },
    ],
  },
  {
    title: "Story discount",
    rules: [
      { key: "volume_discount_bps", label: "Discount for several stories (%)", unit: "percent" },
      { key: "volume_discount_from_placement", label: "Starts from story number", unit: "count" },
      { key: "volume_discount_window_days", label: "Counted over (days)", unit: "days" },
      { key: "max_discount_bps", label: "Highest discount allowed (%)", unit: "percent" },
    ],
  },
  {
    title: "Paying",
    rules: [
      { key: "vat_bps", label: "VAT (%)", unit: "percent" },
      { key: "first_topup_min_fils", label: "Smallest first top-up (AED)", unit: "aed" },
      { key: "topup_min_fils", label: "Smallest later top-up (AED)", unit: "aed" },
    ],
  },
  {
    title: "Expiry",
    rules: [
      { key: "credit_valid_months", label: "New credit is valid for (months)", unit: "months" },
      { key: "returned_credit_days", label: "Extra days when expired credit comes back", unit: "days" },
    ],
  },
  {
    title: "Invite rewards",
    note: "Bonus credit for both sides, once per new client. 0 AED switches it off. A change counts for first top-ups from now on.",
    rules: [
      { key: "referral_reward_fils", label: "Each side gets (AED)", unit: "aed" },
      { key: "referral_min_topup_fils", label: "Smallest first top-up that counts (AED)", unit: "aed" },
      { key: "referral_max_per_year", label: "Most rewards per client in a year", unit: "count" },
    ],
  },
  {
    title: "Tiers and free features",
    note: "These apply to everyone right away. Free features that were used are never taken back.",
    rules: [
      { key: "silver_from_fils", label: "Silver starts at (AED)", unit: "aed" },
      { key: "silver_free_digital_features", label: "Free digital features with Silver", unit: "count" },
      { key: "gold_from_fils", label: "Gold starts at (AED)", unit: "aed" },
      { key: "gold_free_digital_features", label: "More free digital features with Gold", unit: "count" },
      { key: "platinum_from_fils", label: "Platinum starts at (AED)", unit: "aed" },
      { key: "platinum_free_business_features", label: "Free business features with Platinum", unit: "count" },
      { key: "free_digital_max_fils", label: "Free digital feature: price up to (AED)", unit: "aed" },
      { key: "free_business_max_fils", label: "Free business feature: price up to (AED)", unit: "aed" },
    ],
  },
  {
    title: "When to remind clients",
    note: "These apply to everyone right away. They don't change any credit.",
    rules: [
      { key: "tier_nudge_fils", label: "Close to a tier: this much missing or less (AED)", unit: "aed" },
      { key: "low_balance_fils", label: "Low balance: under (AED)", unit: "aed" },
      { key: "expiry_warning_days", label: "Credit expiring: this many days before", unit: "days" },
      { key: "offer_ending_hours", label: "Offer ending: this many hours before", unit: "hours" },
    ],
  },
];

const TIER_KEYS = RULE_GROUPS.find(({ title }) => title.startsWith("Tiers"))!.rules.map(({ key }) => key);

const RULES = RULE_GROUPS.flatMap((group) => group.rules);

/** For a text box: 2500000 fils → "25000", 850 bps → "8.5". */
export function ruleInput(value: number, unit: Unit): string {
  return String(unit === "aed" || unit === "percent" ? value / 100 : value);
}

function showRule(value: number, unit: Unit): string {
  if (unit === "aed") return formatAed(value);
  if (unit === "percent") return formatPercent(value);
  return unit === "count" ? String(value) : `${value} ${value === 1 ? unit.slice(0, -1) : unit}`;
}

/** Reads the form. The database checks the same limits again (update_rules). */
export function readRules(read: (name: string) => string, current: MoneyRules) {
  const errors: Record<string, string> = {};
  const next = { ...current };
  for (const { key, unit } of RULES) {
    const text = read(key);
    const value =
      unit === "aed" || unit === "percent" ? parseAed(text) : /^\d{1,4}$/.test(text) ? Number(text) : null;
    if (value === null) errors[key] = "Please enter a number, like 10.";
    else next[key] = value;
  }

  const check = (key: keyof MoneyRules, isFine: boolean, message: string) => {
    if (!isFine) errors[key] ??= message;
  };
  const range = (key: keyof MoneyRules, min: number, max: number, unit: Unit) =>
    check(
      key,
      Number(next[key]) >= min && Number(next[key]) <= max,
      `Please use ${showRule(min, unit)} to ${showRule(max, unit)}.`,
    );
  range("bonus_1_bps", 0, 5_000, "percent");
  range("bonus_2_bps", 0, 5_000, "percent");
  range("max_discount_bps", 0, 5_000, "percent");
  range("vat_bps", 0, 2_500, "percent");
  range("volume_discount_from_placement", 1, 1_000, "count");
  range("volume_discount_window_days", 1, 365, "days");
  range("credit_valid_months", 1, 60, "months");
  range("returned_credit_days", 1, 365, "days");
  range("expiry_warning_days", 0, 365, "days");
  for (const key of [
    "silver_free_digital_features",
    "gold_free_digital_features",
    "platinum_free_business_features",
  ] as const)
    range(key, 0, 10, "count");
  range("offer_ending_hours", 1, 336, "hours");
  for (const key of ["silver_from_fils", "free_digital_max_fils", "free_business_max_fils"] as const)
    check(key, next[key] > 0, "Please enter more than 0.");
  check("gold_from_fils", next.gold_from_fils > next.silver_from_fils, "Gold must start higher than Silver.");
  check(
    "platinum_from_fils",
    next.platinum_from_fils > next.gold_from_fils,
    "Platinum must start higher than Gold.",
  );
  check("bonus_1_from_fils", next.bonus_1_from_fils > 0, "Please enter more than 0.");
  check("topup_min_fils", next.topup_min_fils > 0, "Please enter more than 0.");
  check(
    "bonus_2_from_fils",
    next.bonus_2_from_fils > next.bonus_1_from_fils,
    "The second level must start higher than the first.",
  );
  check("bonus_2_bps", next.bonus_2_bps >= next.bonus_1_bps, "This can't be lower than the first level.");
  check(
    "volume_discount_bps",
    next.volume_discount_bps <= next.max_discount_bps,
    "This can't be higher than the highest discount allowed.",
  );
  check(
    "first_topup_min_fils",
    next.first_topup_min_fils >= next.topup_min_fils,
    "This can't be lower than the smallest later top-up.",
  );
  check(
    "first_topup_min_fils",
    next.first_topup_min_fils <= next.topup_max_fils,
    `This can't be higher than ${formatAed(next.topup_max_fils)}, the largest top-up.`,
  );

  check(
    "referral_min_topup_fils",
    next.referral_min_topup_fils > 0 && next.referral_min_topup_fils <= next.topup_max_fils,
    `Please use more than 0, up to ${formatAed(next.topup_max_fils)}.`,
  );
  check(
    "referral_reward_fils",
    next.referral_reward_fils <= Math.floor(next.referral_min_topup_fils / 2),
    "This can't be more than half of the smallest first top-up that counts.",
  );
  range("referral_max_per_year", 0, 100, "count");

  const changed = RULES.filter(({ key }) => next[key] !== current[key]);
  return {
    next,
    errors: Object.keys(errors).length ? errors : null,
    changes: Object.fromEntries(changed.map(({ key }) => [key, next[key]])) as Record<string, number>,
  };
}

/**
 * The most you could give away on one top-up: its bonus, the invite rewards of
 * both sides when it is a first one, and then the highest discount.
 */
export function worstCaseBps(rules: MoneyRules): number {
  const rewards = rules.referral_reward_fils * (rules.referral_max_per_year > 0 ? 2 : 1);
  const smallest = Math.max(rules.referral_min_topup_fils, rules.first_topup_min_fils);
  // Rewards weigh most on small top-ups, so only where each bonus starts matters.
  const firstTopups = [smallest, rules.bonus_1_from_fils, rules.bonus_2_from_fils]
    .filter((fils) => fils >= smallest)
    .map((fils) => bonusBps(fils, rules) + Math.ceil((rewards * 10_000) / fils));
  return Math.max(rules.bonus_1_bps, rules.bonus_2_bps, ...firstTopups) + rules.max_discount_bps;
}

export const WORST_CASE_LIMIT_BPS = 2_000;

export function worstCaseWarning(rules: MoneyRules): string | null {
  const worst = worstCaseBps(rules);
  return worst > WORST_CASE_LIMIT_BPS
    ? `The worst case total discount is ${formatPercent(worst)}. That is above ${formatPercent(WORST_CASE_LIMIT_BPS)}, so check that you still earn enough.`
    : null;
}

/** What changes, then the same examples before and after. */
export function previewRules(old: MoneyRules, next: MoneyRules) {
  const arrow = (before: string, after: string) => (before === after ? after : `${before} → ${after}`);
  const lines: [string, string][] = RULES.filter(({ key }) => old[key] !== next[key]).map(
    ({ key, label, unit }) => [
      label.replace(/ \((AED|%|days|months)\)$/, ""),
      arrow(showRule(old[key], unit), showRule(next[key], unit)),
    ],
  );
  for (const fils of [1_000_000, 2_500_000, 5_000_000]) {
    const [before, after] = [quoteTopup(fils, old), quoteTopup(fils, next)];
    if (before.totalFils === after.totalFils && before.bonusFils === after.bonusFils) continue;
    lines.push(
      [`Top up ${formatAed(fils)}: client pays`, arrow(formatAed(before.totalFils), formatAed(after.totalFils))],
      [
        `Top up ${formatAed(fils)}: client gets`,
        arrow(formatAed(fils + before.bonusFils), formatAed(fils + after.bonusFils)),
      ],
    );
  }
  const charge = (rules: MoneyRules) =>
    formatAed(quoteStory(500_000, Math.min(rules.volume_discount_bps, rules.max_discount_bps)).chargeFils);
  if (charge(old) !== charge(next))
    lines.push(["5,000 AED story with the discount", arrow(charge(old), charge(next))]);
  lines.push([
    "Worst case total discount",
    arrow(formatPercent(worstCaseBps(old)), formatPercent(worstCaseBps(next))),
  ]);

  const warnings = [worstCaseWarning(next)];
  const small = next.package_amounts_fils.filter((fils) => fils < next.first_topup_min_fils);
  if (small.length && next.first_topup_min_fils !== old.first_topup_min_fils)
    warnings.push(
      `New clients won't see the ${small.map(formatAed).join(" or ")} package, because it is under the smallest first top-up.`,
    );
  if (TIER_KEYS.some((key) => next[key] !== old[key]))
    warnings.push(
      "Tier changes count for every client right away. Some may gain or lose a tier or an unused free feature.",
    );
  return { lines, warnings: warnings.filter((warning) => warning !== null) };
}
