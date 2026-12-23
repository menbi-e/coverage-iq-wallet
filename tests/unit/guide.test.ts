import { expect, test } from "vitest";
import { guideTip, welcomeSteps, type GuideData, type GuidePage } from "@/lib/guide";
import { aed, RULES } from "../rules";
import { EN } from "@/lib/i18n";

const PAGES: GuidePage[] = ["home", "publications", "compare", "planner", "stories", "story", "new_story", "rewards", "topup", "transactions", "statement", "receipt", "notifications", "account"];
const data = (change: Partial<GuideData> = {}): GuideData => ({
  name: "Noor", companyName: "Noor Skin", hasToppedUp: true,
  wallet: { ready_fils: aed(5_000), held_fils: 0, expiring_fils: 0, next_expiry: null },
  rules: { ...RULES, expiry_warning_days: 30 }, discounts: [0, 0, 500, 500, 500], rewards: [],
  prices: [aed(2_000), aed(5_000), aed(5_100)], stories: [], unread: 0, ...change,
});
const story = (status: GuideData["stories"][number]["status"], ended_by: string | null = null) => ({ status, ended_by, next_choice: null });

test("the welcome steps follow the real data and disappear when done", () => {
  const done = (change: Partial<GuideData>) => welcomeSteps(data(change))?.map(({ isDone }) => isDone);
  expect(done({ hasToppedUp: false, companyName: "My company" })).toEqual([false, false, false]);
  expect(done({ hasToppedUp: false })).toEqual([true, false, false]);
  expect(done({ stories: [story("draft")] })).toEqual([true, true, false]);
  expect(done({ stories: [story("cancelled")] })).toBeUndefined();
  expect(done({ name: "", stories: [story("live")] })).toEqual([false, true, true]);
});

test("tips use the client's own numbers", () => {
  expect(guideTip("home", data(), EN)).toBe("Your 5,000 AED covers a story in 2 of our 3 publications.");
  expect(guideTip("publications", data({ discounts: [500, 500, 500, 500, 500] }), EN)).toBe("Your 5% discount is already taken off the prices here.");
  expect(guideTip("home", data({ discounts: [500, 500, 500, 500, 500] }), EN)).toContain("3 of our 3");
  expect(guideTip("home", data({ stories: [story("cancelled", "outlet")] }), EN)).toContain("1 story didn't get published");
  expect(guideTip("stories", data({ stories: [story("draft")] }), EN)).toContain("1 draft is not sent yet");
  expect(guideTip("new_story", data(), EN)).toBe("Request 2 stories now, and the next one gets 5% off.");
});

test("every page has one short tip, never called AI, also for a new client", () => {
  const empty = data({ hasToppedUp: false, wallet: { ready_fils: 0, held_fils: 0, expiring_fils: 0, next_expiry: null }, prices: [], discounts: NO_DISCOUNT });
  for (const page of PAGES)
    for (const given of [data(), empty]) {
      const tip = guideTip(page, given, EN);
      expect(tip.length).toBeGreaterThan(10);
      expect(tip.length).toBeLessThan(140);
      expect(tip).not.toMatch(/\bAI\b|undefined|NaN|null/);
    }
});
const NO_DISCOUNT = [0, 0, 0, 0, 0];
