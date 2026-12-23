import { expect, test } from "vitest";
import { timeLeft } from "@/components/offer-card";
import { fromDubaiInput, toDubaiInput } from "@/lib/dates";
import { emailContent, renderEmail, type QueuedEmail } from "@/lib/email/content";
import { previewNudge, unknownWord } from "@/lib/nudges";
import { promoStatus, type Promo } from "@/lib/promos";
import { canUseFreeFeature, readyFeatures, rewardProgress, tierPerks, type Reward } from "@/lib/rewards";
import { betterDiscount, discountLabel, type Story } from "@/lib/stories";
import { aed } from "../rules";
import { EN } from "@/lib/i18n";

const reward = (tier: Reward["tier"], from: number, spent: number, extra: Partial<Reward> = {}): Reward => ({
  tier, from_fils: aed(from), progress_fils: aed(spent), is_reached: spent >= from, given: 1, used: 0,
  feature: tier === "platinum" ? "business" : "digital", max_price_fils: aed(tier === "platinum" ? 4_500 : 2_600),
  available: spent >= from ? 1 : 0, has_priority: tier !== "silver", ...extra,
});
const all = (spent: number) => [reward("silver", 10_000, spent), reward("gold", 30_000, spent), reward("platinum", 75_000, spent)];

test("progress to the next tier is exact and never full too early", () => {
  expect(rewardProgress(all(7_100))).toMatchObject({ missing: aed(2_900), percent: 71, current: undefined, next: { tier: "silver" } });
  expect(rewardProgress(all(29_999.99))).toMatchObject({ missing: 1, percent: 99, current: { tier: "silver" } });
  expect(rewardProgress(all(75_000))).toMatchObject({ missing: 0, percent: 100, current: { tier: "platinum" }, next: undefined });
});

test("free features fit the right type and price only", () => {
  const digital = (price: number) => ({ tier: "digital" as const, price_fils: aed(price) });
  expect(canUseFreeFeature(all(10_000), digital(2_600))).toBe(true);
  expect(canUseFreeFeature(all(10_000), digital(2_600.01))).toBe(false);
  expect(canUseFreeFeature(all(10_000), { tier: "business", price_fils: aed(1_000) })).toBe(false);
  expect(canUseFreeFeature(all(9_999), digital(100))).toBe(false);
  expect(canUseFreeFeature(all(10_000), undefined)).toBe(false);
  expect(readyFeatures(all(75_000), EN).map(({ name }) => name)).toEqual(["2 free digital features", "1 free business feature"]);
  expect(readyFeatures(all(0), EN)).toEqual([]);
  expect(tierPerks(all(0)[2], EN)).toEqual(["1 free business feature, worth up to 4,500 AED", "Priority pitching"]);
});

test("the better discount wins, a tie keeps the code", () => {
  expect(betterDiscount(500, 1_000)).toEqual({ bps: 1_000, usesPromo: true });
  expect(betterDiscount(500, 500)).toEqual({ bps: 500, usesPromo: false });
  expect(betterDiscount(0, 0)).toEqual({ bps: 0, usesPromo: false });
  expect(discountLabel({ discount_bps: 850, discount_reason: "promo", promo_code: "EID10" }, EN)).toBe("Discount (8.5%, code EID10)");
});

test("times are read as Dubai time", () => {
  expect(fromDubaiInput("2026-12-24T01:30")).toBe("2026-12-23T21:30:00.000Z");
  expect(toDubaiInput("2026-12-23T21:30:00.000Z")).toBe("2026-12-24T01:30");
  for (const wrong of ["", "2026-02-30T10:00", "2026-12-24T24:00", "tomorrow"]) expect(fromDubaiInput(wrong)).toBeNull();
});

test("the countdown", () => {
  expect([0, 59, 3_661, 86_400, 200_000].map((seconds) => timeLeft(seconds, EN))).toEqual(["00:00:00", "00:00:59", "01:01:01", "1 day 00:00:00", "2 days 07:33:20"]);
});

test("a code's status in the admin list", () => {
  const promo = { is_active: true, is_offer: false, starts_at: "2026-01-01T00:00:00Z", ends_at: "2026-02-01T00:00:00Z", max_uses: 2 } as Promo;
  const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
  expect(promoStatus(promo, 0, at("2025-12-31"))).toBe("Not started yet");
  expect(promoStatus(promo, 1, at("2026-01-10"))).toBe("Running");
  expect(promoStatus(promo, 2, at("2026-01-10"))).toBe("Used up");
  expect(promoStatus(promo, 0, at("2026-02-01"))).toBe("Ended");
  expect(promoStatus({ ...promo, is_active: false }, 0, at("2026-01-10"))).toBe("Switched off");
});

test("reminder wording is previewed, and unknown words are found", () => {
  expect(previewNudge("tier_close", "Spend another {amount} to unlock {perk}.")).toBe("Spend another 2,900 AED to unlock a free feature placement.");
  expect(unknownWord("tier_close", "{amount} {tier}")).toBeNull();
  expect(["{code}", "{amount", "a } b", "{constructor}"].map((text) => unknownWord("low_balance", text))).toEqual(["{code}", "{", "}", "{constructor}"]);
});

const story = {
  id: "s1", title: "<b>Big</b> & new", publication_name: "Arabian Business", price_fils: aed(5_000), charge_fils: aed(4_500),
  discount_fils: aed(500), discount_bps: 1_000, discount_reason: "promo", promo_code: "EID10", free_feature_tier: null, live_url: "https://ab.com/x?a=1&b=2",
} as Story;
const email = (extra: object) => ({ id: 1, to_email: "a@b.c", to_name: "A", type: "story", kind: "live", amount_fils: aed(4_500), reason: null, story, ...extra }) as QueuedEmail;

test("the live email names the outlet and the exact amount, and is safe to show", () => {
  const { subject, html, text } = renderEmail(email({}), "https://app.test", EN);
  expect(subject).toBe("Your story is live in Arabian Business, 4,500 AED deducted");
  expect(html).not.toContain("<b>Big");
  expect(html).toContain("&#60;b&#62;Big&#60;/b&#62; &#38; new");
  expect(html).toContain('name="viewport"');
  expect(text).toContain("Discount (10%, code EID10): - 500 AED");
  expect(text).toContain("https://ab.com/x?a=1&b=2");
});

test("free features and refunds in emails", () => {
  const free = email({ amount_fils: null, story: { ...story, charge_fils: 0, discount_fils: 0, free_feature_tier: "silver" } });
  expect(emailContent(free, "", EN)).toMatchObject({ subject: "Your story is live in Arabian Business, free feature", text: expect.stringContaining("nothing was charged") });
  const refund = emailContent(email({ kind: "story_refunded", reason: "Wrong photo" }), "https://app.test", EN);
  expect(refund.rows).toContainEqual(["Reason", "Wrong photo"]);
  expect(refund.footer).toContain("always sent");
  expect(renderEmail(email({ kind: "requested", story: { ...story, title: "a\nBcc: x" } }), "", EN).subject).not.toContain("\n");
});
