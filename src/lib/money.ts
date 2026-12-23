import type { T } from "./i18n";
import type { Database } from "./supabase/types";

/** 1 AED = 100 fils. Money is always whole fils, never decimals. */
export const FILS_PER_AED = 100;

export type MoneyRules = Database["public"]["Tables"]["settings"]["Row"];

const wholeAed = new Intl.NumberFormat("en-US");

/** 2625000 → "26,250 AED". Shows fils only when there are any. */
export function formatAed(fils: number): string {
  const sign = fils < 0 ? "-" : "";
  const size = Math.abs(fils);
  const rest = size % FILS_PER_AED;
  const decimals = rest ? `.${String(rest).padStart(2, "0")}` : "";
  return `${sign}${wholeAed.format(Math.floor(size / FILS_PER_AED))}${decimals} AED`;
}

/** 2625050 → "26250.50", for spreadsheets. */
export function plainAed(fils: number): string {
  const size = Math.abs(fils);
  const rest = String(size % FILS_PER_AED).padStart(2, "0");
  return `${fils < 0 ? "-" : ""}${Math.floor(size / FILS_PER_AED)}.${rest}`;
}

/** 800 → "8%" */
export function formatPercent(bps: number): string {
  return `${bps / 100}%`;
}

/** Reads a typed amount like "12,500". Null unless it is whole AED. */
export function parseWholeAed(text: string): number | null {
  const digits = text.replace(/[,\s]/g, "");
  if (!/^\d{1,9}$/.test(digits)) return null;
  return Number(digits) * FILS_PER_AED;
}

/** Reads "1,234.50" as 123450 fils, and "8.5" percent as 850. Null if it isn't a number. */
export function parseAed(text: string): number | null {
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(text.replace(/[,\s]/g, ""));
  return match && Number(match[1]) * FILS_PER_AED + Number((match[2] ?? "").padEnd(2, "0"));
}

/** The bonus percent of a top-up. */
export const bonusBps = (creditFils: number, rules: MoneyRules) =>
  creditFils >= rules.bonus_2_from_fils
    ? rules.bonus_2_bps
    : creditFils >= rules.bonus_1_from_fils
      ? rules.bonus_1_bps
      : 0;

/**
 * What a top-up costs and gives, for showing before payment. The database works
 * it out again (start_topup) and refuses to go on if the total is different.
 */
export function quoteTopup(creditFils: number, rules: MoneyRules) {
  const bonusFils = Math.floor((creditFils * bonusBps(creditFils, rules)) / 10_000);
  const vatFils = Math.floor((creditFils * rules.vat_bps + 5_000) / 10_000);
  const included = Math.floor(creditFils / rules.included_every_fils);

  return {
    creditFils,
    bonusFils,
    vatFils,
    totalFils: creditFils + vatFils,
    pressReleases: included * rules.included_press_releases,
    bios: included * rules.included_bios,
  };
}

/** A plain-words reason the amount can't be used, or null if it is fine. */
export function topupAmountProblem(
  creditFils: number | null,
  rules: MoneyRules,
  isFirst: boolean,
  t: T,
): string | null {
  if (creditFils === null) return t("Please enter a whole amount in AED, like 15,000.");
  const min = isFirst ? rules.first_topup_min_fils : rules.topup_min_fils;
  if (creditFils < min)
    return isFirst
      ? t("Your first top-up must be at least {amount}.", { amount: t.aed(min) })
      : t("Please top up at least {amount}.", { amount: t.aed(min) });
  if (creditFils > rules.topup_max_fils)
    return t("The most you can top up at once is {amount}.", { amount: t.aed(rules.topup_max_fils) });
  return null;
}

/** "2 press releases and 2 bios", or null when nothing is included. */
export function includedText(pressReleases: number, bios: number, t: T): string | null {
  const parts = [
    pressReleases && t.n("press_releases", pressReleases),
    bios && t.n("bios", bios),
  ].filter((part): part is string => Boolean(part));
  if (parts.length === 2) return t("{first} and {second}", { first: parts[0], second: parts[1] });
  return parts[0] ?? null;
}

export function receiptName(receiptNumber: number): string {
  return `CIQ-${String(receiptNumber).padStart(6, "0")}`;
}
