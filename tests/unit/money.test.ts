import { describe, expect, test } from "vitest";
import { formatAed, parseWholeAed, plainAed, quoteTopup, topupAmountProblem } from "@/lib/money";
import { aed, RULES } from "../rules";
import { EN } from "@/lib/i18n";

describe("quoteTopup", () => {
  test.each([
    // credit, bonus, VAT, total, included
    [10_000, 0, 500, 10_500, 1],
    [24_999, 0, 1_249.95, 26_248.95, 2],
    [25_000, 2_000, 1_250, 26_250, 2],
    [49_999, 3_999.92, 2_499.95, 52_498.95, 4],
    [50_000, 5_000, 2_500, 52_500, 5],
    [500_000, 50_000, 25_000, 525_000, 50],
  ])("%d AED", (credit, bonus, vat, total, included) => {
    expect(quoteTopup(aed(credit), RULES)).toEqual({
      creditFils: aed(credit),
      bonusFils: Math.round(aed(bonus)),
      vatFils: Math.round(aed(vat)),
      totalFils: Math.round(aed(total)),
      pressReleases: included,
      bios: included,
    });
  });

  test("always gives whole fils", () => {
    for (const fils of [2_500_001, 3_333_333, 4_999_999]) {
      expect(Object.values(quoteTopup(fils, RULES)).every(Number.isInteger)).toBe(true);
    }
  });
});

test("minimum and maximum amounts", () => {
  expect(topupAmountProblem(aed(9_999), RULES, true, EN)).toContain("first top-up");
  expect(topupAmountProblem(aed(10_000), RULES, true, EN)).toBeNull();
  expect(topupAmountProblem(aed(999), RULES, false, EN)).toContain("1,000 AED");
  expect(topupAmountProblem(aed(1_000), RULES, false, EN)).toBeNull();
  expect(topupAmountProblem(aed(500_000), RULES, false, EN)).toBeNull();
  expect(topupAmountProblem(aed(500_001), RULES, false, EN)).toContain("500,000 AED");
  expect(topupAmountProblem(null, RULES, false, EN)).toContain("whole amount");
});

test("reading typed amounts", () => {
  expect(parseWholeAed("12,500")).toBe(aed(12_500));
  expect(parseWholeAed(" 12 500 ")).toBe(aed(12_500));
  for (const bad of ["", "12.5", "-5", "1e5", "abc", "0x10", "9999999999"])
    expect(parseWholeAed(bad)).toBeNull();
});

test("showing amounts", () => {
  expect(formatAed(0)).toBe("0 AED");
  expect(formatAed(2_625_000)).toBe("26,250 AED");
  expect(formatAed(105)).toBe("1.05 AED");
  expect(plainAed(-2_625_050)).toBe("-26250.50");
  expect(plainAed(5)).toBe("0.05");
});
