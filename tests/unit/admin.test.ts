import { expect, test } from "vitest";
import { auditChanges } from "@/lib/audit";
import { parseAed, type MoneyRules } from "@/lib/money";
import { previewRules, readRules, RULE_GROUPS, ruleInput, worstCaseBps, worstCaseWarning } from "@/lib/rules";
import { aed, RULES } from "../rules";

const current = {
  ...RULES, package_amounts_fils: [aed(10_000), aed(25_000), aed(50_000)], volume_discount_bps: 500,
  volume_discount_from_placement: 3, volume_discount_window_days: 30, max_discount_bps: 1_000,
  credit_valid_months: 12, expiry_warning_days: 30, returned_credit_days: 30, low_balance_fils: aed(5_000), version: 1,
  silver_from_fils: aed(10_000), silver_free_digital_features: 1, gold_from_fils: aed(30_000), gold_free_digital_features: 1,
  platinum_from_fils: aed(75_000), platinum_free_business_features: 1, free_digital_max_fils: aed(2_600),
  free_business_max_fils: aed(4_500), tier_nudge_fils: aed(3_000), offer_ending_hours: 48,
  referral_reward_fils: aed(500), referral_min_topup_fils: aed(10_000), referral_max_per_year: 5,
} as MoneyRules;

/** Fills in the form with the current rules, except for some fields. */
function submit(changes: Record<string, string>) {
  const values = Object.fromEntries(
    RULE_GROUPS.flatMap((group) => group.rules).map(({ key, unit }) => [key, ruleInput(current[key], unit)]),
  );
  return readRules((name) => ({ ...values, ...changes })[name], current);
}

test("amounts are read exactly", () => {
  expect(["1,234.5", "0.01", "8.5", "0"].map(parseAed)).toEqual([123_450, 1, 850, 0]);
  expect(["", "-1", "1.234", "abc", "1e5", "1.", "9999999999"].map(parseAed)).toEqual(Array(7).fill(null));
});

test("an untouched form changes nothing, and only real changes are sent", () => {
  expect(submit({})).toMatchObject({ errors: null, changes: {} });
  expect(submit({ vat_bps: "5.5", first_topup_min_fils: "12,000" })).toMatchObject({
    errors: null, changes: { vat_bps: 550, first_topup_min_fils: aed(12_000) },
  });
});

test("rules that don't fit together are refused next to the right field", () => {
  for (const [key, value] of [
    ["bonus_1_bps", "60"], ["bonus_2_bps", "7"], ["bonus_2_from_fils", "25000"], ["bonus_1_from_fils", "0"],
    ["volume_discount_bps", "11"], ["vat_bps", "26"], ["vat_bps", "five"], ["first_topup_min_fils", "500"],
    ["first_topup_min_fils", "600000"], ["credit_valid_months", "0"], ["credit_valid_months", "1.5"], ["low_balance_fils", "-1"],
    ["silver_from_fils", "0"], ["gold_from_fils", "10000"], ["platinum_from_fils", "30000"], ["silver_free_digital_features", "11"],
    ["free_digital_max_fils", "0"], ["tier_nudge_fils", "-1"], ["offer_ending_hours", "0"], ["offer_ending_hours", "337"],
    ["referral_reward_fils", "5001"], ["referral_min_topup_fils", "0"], ["referral_min_topup_fils", "600000"], ["referral_max_per_year", "101"],
  ]) expect(Object.keys(submit({ [key]: value }).errors ?? {})).toContain(key);
});

test("the worst case counts the bonus, both invite rewards and the largest discount", () => {
  const noInvites = { ...current, referral_reward_fils: 0 };
  expect(worstCaseBps(noInvites)).toBe(2_000);
  expect(worstCaseWarning(noInvites)).toBeNull();
  expect(worstCaseWarning({ ...noInvites, bonus_2_bps: 1_001 })).toContain("20.01%");
  // 25,000 AED: 8% bonus, 1,000 AED of rewards is 4%, and 10% discount.
  expect(worstCaseBps(current)).toBe(2_200);
  // Nobody gets the inviter's part.
  expect(worstCaseBps({ ...current, referral_max_per_year: 0 })).toBe(2_100);
  // On a small first top-up without a bonus the rewards weigh most.
  expect(worstCaseBps({ ...current, referral_reward_fils: aed(2_000) })).toBe(5_000);
  // Larger first top-ups only: the small ones can't earn a reward.
  expect(worstCaseBps({ ...current, referral_min_topup_fils: aed(50_000) })).toBe(2_200);
});

test("the preview shows examples before and after", () => {
  const { lines, warnings } = previewRules(current, submit({ bonus_1_bps: "10", bonus_2_bps: "12", first_topup_min_fils: "20000" }).next);
  expect(lines).toEqual([
    ["First level bonus", "8% → 10%"],
    ["Second level bonus", "10% → 12%"],
    ["Smallest first top-up", "10,000 AED → 20,000 AED"],
    ["Top up 25,000 AED: client pays", "26,250 AED"],
    ["Top up 25,000 AED: client gets", "27,000 AED → 27,500 AED"],
    ["Top up 50,000 AED: client pays", "52,500 AED"],
    ["Top up 50,000 AED: client gets", "55,000 AED → 56,000 AED"],
    ["Worst case total discount", "22% → 24%"],
  ]);
  expect(warnings).toHaveLength(2);
});

test("changing a tier warns that it counts for everyone", () => {
  const { lines, warnings } = previewRules(current, submit({ silver_from_fils: "12000" }).next);
  expect(lines[0]).toEqual(["Silver starts at", "10,000 AED → 12,000 AED"]);
  expect(warnings).toEqual([expect.stringContaining("worst case"), expect.stringContaining("every client right away")]);
});

test("audit values are shown in plain words", () => {
  expect(auditChanges({ ready_fils: 100, status: "requested" }, { ready_fils: 250, status: "not_published", sectors: ["A", "B"] })).toEqual([
    { label: "Ready to spend", before: "1 AED", after: "2.50 AED" },
    { label: "Status", before: "Requested", after: "Not published" },
    { label: "Sectors", before: null, after: "A, B" },
  ]);
});
