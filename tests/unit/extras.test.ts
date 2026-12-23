import { expect, test } from "vitest";
import { badges, streakText } from "@/lib/badges";
import { imageExtension } from "@/lib/images";
import { dubaiMonth, makeStatement, monthsBetween } from "@/lib/statement";
import { TRANSACTION_TYPES, type Transaction } from "@/lib/transactions";
import type { TransactionType } from "@/lib/supabase/types";
import { EN } from "@/lib/i18n";

test("months follow Dubai time", () => {
  expect(dubaiMonth("2026-11-30T19:59:59Z")).toBe("2026-11");
  expect(dubaiMonth("2026-11-30T20:00:00Z")).toBe("2026-12");
  expect(monthsBetween("2025-11", "2026-02")).toEqual(["2026-02", "2026-01", "2025-12", "2025-11"]);
  expect(monthsBetween("2026-02", "2026-02")).toEqual(["2026-02"]);
});

const line = (type: TransactionType, paid: number, bonus: number, ready: number, held: number) =>
  ({ id: 1, type, paid_fils: paid, bonus_fils: bonus, amount_fils: paid + bonus, ready_after_fils: ready, held_after_fils: held }) as Transaction;

test("every type of transaction lands in the summary exactly once", () => {
  for (const type of Object.keys(TRANSACTION_TYPES) as TransactionType[]) {
    const { sign } = TRANSACTION_TYPES[type];
    const total = 1_000 + sign * 30;
    const result = makeStatement({ opening: { topup: 1_000, hold: 400 }, lines: [line(type, 10, 20, total, 0)], discounts_fils: 0 });
    expect([type, result.opening, result.closing]).toEqual([type, 1_000, total]);
    expect(result.changes.reduce((sum, [, fils]) => sum + fils, 0)).toBe(sign * 30);
  }
});

test("a statement that doesn't match the history is refused", () => {
  expect(() => makeStatement({ opening: {}, lines: [line("topup", 100, 0, 99, 0)], discounts_fils: 0 })).toThrow("match");
});

test("images are known by their content, not their name", () => {
  const text = (value: string) => new TextEncoder().encode(value);
  expect(imageExtension(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("png");
  expect(imageExtension(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpg");
  expect(imageExtension(text("RIFF0000WEBPVP8 "))).toBe("webp");
  for (const bad of ["<svg onload=alert(1)>", "%PDF-1.7", "GIF89a", "RIFF0000WAVE", ""]) expect(imageExtension(text(bad))).toBeNull();
});

test("locked badges say how to earn them", () => {
  const none = badges({ live_stories: 0, publication_tiers: [], streak: 0, best_streak: 0 }, EN);
  expect(none.map(({ isEarned }) => isEarned)).toEqual([false, false, false, false]);
  const some = badges({ live_stories: 5, publication_tiers: ["digital", "tier_1"], streak: 1, best_streak: 3 }, EN);
  expect(some.map(({ isEarned }) => isEarned)).toEqual([true, true, false, true]);
  expect(some[2].how).toContain("Business");
  expect(some[2].how).not.toContain("Digital");
  expect(streakText({ live_stories: 1, publication_tiers: [], streak: 1, best_streak: 1 }, EN)).toContain("1 month in a row");
});
