import { expect, test } from "vitest";
import { checkLink } from "@/lib/form";
import { quoteStory, whatBalanceGets, type Publication } from "@/lib/stories";
import { aed } from "../rules";

test("discount is taken off the price in whole fils", () => {
  expect(quoteStory(aed(2_000), 500)).toEqual({
    priceFils: aed(2_000), discountFils: aed(100), chargeFils: aed(1_900),
  });
  expect(quoteStory(aed(4_500), 0).chargeFils).toBe(aed(4_500));
  expect(quoteStory(333, 500)).toEqual({ priceFils: 333, discountFils: 16, chargeFils: 317 });
});

test("what a balance gets uses the cheapest real price in each tier", () => {
  const list = [
    { name: "A", tier: "tier_1", price_fils: aed(7_000) },
    { name: "B", tier: "tier_1", price_fils: aed(6_000) },
    { name: "C", tier: "business", price_fils: aed(3_000) },
    { name: "D", tier: "digital", price_fils: aed(20_000) },
  ] as Publication[];
  const result = whatBalanceGets(aed(16_600), list);
  expect(result.map(({ tier, count, cheapest }) => [tier, count, cheapest.name])).toEqual([
    ["tier_1", 2, "B"],
    ["business", 5, "C"],
  ]);
  expect(whatBalanceGets(0, list)).toEqual([]);
  expect(whatBalanceGets(aed(16_600), [])).toEqual([]);
});

test("links must be real web links, and live links must be https", () => {
  expect(checkLink("https://example.com/story", { httpsOnly: true })).toBeUndefined();
  expect(checkLink("http://example.com/files")).toBeUndefined();
  for (const bad of ["http://example.com", "example.com", "https://", "https://nodot", "https://a b.com", "javascript:alert(1)"])
    expect(checkLink(bad, { httpsOnly: true })).toBeDefined();
  expect(checkLink("javascript:alert(1)")).toBeDefined();
});
