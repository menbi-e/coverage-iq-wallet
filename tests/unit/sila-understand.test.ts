import { describe, expect, test } from "vitest";
import { readAmounts, simplify } from "@/lib/sila/text";
import { understand, type Context } from "@/lib/sila/understand";
import { PUBLICATIONS } from "../publications";
import { aed } from "../rules";
import { ARABIC_CASES, ENGLISH } from "./sila-phrases";

const hear = (question: string, companyName = "Palm Bakery", context: Context | null = null) =>
  understand(question, { publications: PUBLICATIONS, companyName, context, thisMonth: "2026-12" });

describe.each([["English", ENGLISH], ["Arabic", ARABIC_CASES]])("%s", (_, cases) => {
  test("has at least 60 phrases", () => expect(new Set(cases.map(([question]) => question)).size).toBeGreaterThanOrEqual(60));
  test.each(cases)("%s → %s", (question, topic, expected = {}) => {
    const { names, ...rest } = expected;
    const heard = hear(question);
    expect(heard).toMatchObject({ topic, ...rest });
    if (names) expect(heard.publications.map(({ name }) => name).sort()).toEqual([...names].sort());
  });
});

test("amounts in all the ways people write them", () => {
  const amounts = (text: string) => readAmounts(simplify(text)).map(({ fils }) => fils / 100);
  for (const text of [
    "10k", "10 K", "10,000", "10000", "10 000", "AED 10,000", "10,000AED", "10000.00", "ten thousand", "10 thousand", "10 grand",
    "١٠٬٠٠٠", "١٠٠٠٠ درهم", "10 آلاف", "١٠ آلاف", "عشرة آلاف", "عشره الاف", "عشر تلاف", "عشرتلاف", "بعشرة آلاف درهم",
  ]) expect([text, amounts(text)]).toEqual([text, [10_000]]);
  for (const [text, amount] of [
    ["1.5k", 1_500], ["twenty five thousand", 25_000], ["twenty-five thousand dirhams", 25_000], ["two thousand five hundred", 2_500],
    ["two thousand and five hundred", 2_500], ["a thousand", 1_000], ["half a million", 500_000], ["500 aed", 500], ["fifty k", 50_000],
    ["خمسة وعشرين ألف", 25_000], ["ألفين", 2_000], ["ألفين وخمسمية", 2_500], ["ألف درهم", 1_000], ["خمسين ألف", 50_000], ["نص مليون", 500_000],
    ["ميتين وخمسين ألف", 250_000], ["٢٫٥ ألف", 2_500], ["10.50 درهم", 10.5],
  ] as const) expect([text, amounts(text)]).toEqual([text, [amount]]);
  for (const text of ["2 stories", "in 2026", "tier 1", "one story", "k", "3 days", "خبر واحد", "اليوم", ""]) expect([text, amounts(text)]).toEqual([text, []]);
  expect(amounts("between 3000 and 5000")).toEqual([3_000, 5_000]);
});

test("their own company name is fine, also when it is written like another client's question", () => {
  expect(hear("show Noor Skin's balance", "Noor Skin").topic).toBe("balance");
  expect(hear("رصيد Noor Skin", "Noor Skin").topic).toBe("balance");
  expect(hear("statement of noor skin", "Noor Skin").topic).toBe("statement");
});

test("a short follow-up keeps the subject", () => {
  const first = hear("magazines under 5k");
  const context: Context = { topic: "find", goal: null, tier: null, sector: null, market: null, language: null, maxFils: first.maxFils, canAfford: false };
  expect(hear("and in arabic?", undefined, context)).toMatchObject({ topic: "find", language: "Arabic", maxFils: aed(5_000) });
  expect(hear("تحت ٣٠٠٠", undefined, context)).toMatchObject({ topic: "find", maxFils: aed(3_000) });
  const plan: Context = { ...context, topic: "plan", goal: "launch", maxFils: null };
  expect(hear("10k", undefined, plan)).toMatchObject({ topic: "plan", goal: "launch", amountFils: aed(10_000) });
  expect(hear("عشرة آلاف", undefined, plan)).toMatchObject({ topic: "plan", goal: "launch", amountFils: aed(10_000) });
  expect(hear("what is my balance", undefined, plan).topic).toBe("balance");
  expect(hear("banana", undefined, plan).topic).toBeNull();
});

test("strange input never breaks it, and stays quick", () => {
  const start = performance.now();
  for (const text of ["'; drop table stories; --", "﷽", "🎉🎉", "a".repeat(5_000), "ب".repeat(5_000), "9".repeat(400), "1e999", "constructor __proto__ toString", "k ".repeat(200), "ثلاثة ".repeat(80)])
    expect(() => hear(text)).not.toThrow();
  expect(performance.now() - start).toBeLessThan(2_000);
});
