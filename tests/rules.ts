import type { MoneyRules } from "@/lib/money";

/** The starting money rules from CLAUDE.md. */
export const RULES = {
  first_topup_min_fils: 1_000_000,
  topup_min_fils: 100_000,
  topup_max_fils: 50_000_000,
  bonus_1_from_fils: 2_500_000,
  bonus_1_bps: 800,
  bonus_2_from_fils: 5_000_000,
  bonus_2_bps: 1000,
  vat_bps: 500,
  included_every_fils: 1_000_000,
  included_press_releases: 1,
  included_bios: 1,
} as MoneyRules;

export const aed = (amount: number) => amount * 100;
