import { expect, test } from "vitest";
import { EN } from "@/lib/i18n";
import {
  checkPlanTexts, GOALS, planMoneyProblem, planReason, pricePlan, suggestMixes, type GoalKey,
} from "@/lib/planner";
import type { Publication } from "@/lib/stories";
import { aed } from "../rules";

const make = (name: string, tier: Publication["tier"], price: number, days: number, sectors: string[], markets = ["UAE"], languages = ["English"]) =>
  ({ id: name, name, tier, price_fils: aed(price), turnaround_days: days, sectors, markets, languages, is_active: true }) as Publication;
const LIST = [
  make("National", "tier_1", 7_500, 14, ["Business", "Technology"]),
  make("Bayan", "tier_1", 6_000, 14, ["Business", "Finance"], ["UAE"], ["Arabic"]),
  make("Arab", "tier_1", 7_000, 14, ["Business"], ["KSA"]),
  make("Gulf", "business", 4_000, 10, ["Finance", "Technology"], ["UAE", "KSA"]),
  make("Argaam", "business", 4_000, 7, ["Finance"], ["KSA"], ["Arabic", "English"]),
  make("Lovin", "digital", 2_000, 3, ["Lifestyle"]),
  make("Wamda", "digital", 2_500, 7, ["Startups", "Technology"], ["UAE", "KSA"]),
  { ...make("Hidden", "digital", 100, 1, ["Finance", "Startups"], ["KSA"], ["Arabic"]), is_active: false },
];
const NONE = [0, 0, 0, 0, 0];
const FROM_THIRD = [0, 0, 500, 500, 500];
const suggest = (goal: GoalKey, budget: number, sector = "", discounts = FROM_THIRD) =>
  suggestMixes(LIST, { goal, sector, budgetFils: aed(budget) }, discounts);
const names = (result: ReturnType<typeof suggest>) => result.mixes.map((mix) => mix.publications.map(({ name }) => name));

test("the discount starts at the right story, cheapest first", () => {
  const plan = pricePlan([LIST[0], LIST[5], LIST[3]], FROM_THIRD);
  expect(plan.lines.map((line) => [line.publication.name, line.chargeFils])).toEqual([
    ["Lovin", aed(2_000)], ["Gulf", aed(4_000)], ["National", aed(7_125)],
  ]);
  expect(plan).toMatchObject({ priceFils: aed(13_500), discountFils: aed(375), chargeFils: aed(13_125) });
});

test("each goal only suggests publications that fit it", () => {
  expect(names(suggest("launch", 9_000))[0]).toEqual(["Lovin", "Wamda", "Argaam"]);
  expect(names(suggest("trust", 13_500))[0]).toEqual(["Bayan", "Arab"]);
  expect(names(suggest("arabic", 50_000))).toEqual([["Bayan", "Argaam"], ["Bayan"]]);
  expect(names(suggest("investors", 8_000))[0]).toEqual(["Argaam", "Gulf"]);
  expect(names(suggest("ksa", 11_000))[0]).toEqual(["Argaam", "Arab"]);
});

test("no mix is ever over the budget, hidden, repeated or too long, and the same choices give the same mixes", () => {
  for (const goal of Object.keys(GOALS) as GoalKey[])
    for (const sector of ["", "Finance", "Technology", "Lifestyle"])
      for (const discounts of [NONE, FROM_THIRD, [500, 500, 500, 500, 500]])
        for (let budget = 0; budget <= 30_000; budget += 650) {
          const result = suggest(goal, budget, sector, discounts);
          expect(suggestMixes([...LIST].reverse(), { goal, sector, budgetFils: aed(budget) }, discounts)).toEqual(result);
          expect(result.mixes.length).toBeLessThanOrEqual(3);
          const sets = names(result).map((mix) => [...mix].sort().join());
          expect(new Set(sets).size).toBe(sets.length);
          for (const { publications } of result.mixes) {
            expect(pricePlan(publications, discounts).chargeFils).toBeLessThanOrEqual(aed(budget));
            expect(publications.length).toBeGreaterThan(0);
            expect(publications.length).toBeLessThanOrEqual(5);
            expect(new Set(publications).size).toBe(publications.length);
            expect(publications.every((p) => p.is_active && GOALS[goal].fits(p))).toBe(true);
          }
        }
});

test("a sector narrows the list, and is left out when nothing covers it", () => {
  expect(names(suggest("trust", 7_500, "Technology"))).toEqual([["National"], ["Gulf"]]);
  const none = suggest("arabic", 10_000, "Lifestyle");
  expect(none.ignoredSector).toBe(true);
  expect(names(none)[0]).toEqual(["Bayan", "Argaam"]);
  expect(suggest("launch", 1_000)).toEqual({ mixes: [], ignoredSector: false });
});

test("reasons are true for the publication, also after a swap", () => {
  expect(planReason(LIST[4], "ksa", "Finance", EN)).toBe("Made for readers in Saudi Arabia. It covers Finance.");
  expect(planReason(LIST[5], "ksa", "Finance", EN)).toBe('You picked this one yourself. It doesn\'t match "Grow in KSA".');
  expect(planReason(LIST[3], "investors", "Lifestyle", EN)).toBe("Covers finance, a subject investors follow.");
});

test("the page stops a plan over the budget or the balance, and empty texts", () => {
  expect(planMoneyProblem(aed(100), aed(100), aed(100), EN)).toBeNull();
  expect(planMoneyProblem(aed(100) + 1, aed(100), aed(200), EN)).toContain("0.01 AED over your budget");
  expect(planMoneyProblem(aed(300), aed(100), aed(200), EN)).toContain("100 AED more than you have ready");
  expect(checkPlanTexts([{ id: "a", publicationId: "x", title: " ", description: "ok" }])).toEqual({ "title-a": "Please enter a title." });
  expect(checkPlanTexts([{ id: "a", publicationId: "x", title: "ok", description: "y".repeat(1_001) }])).toHaveProperty("description-a");
});
