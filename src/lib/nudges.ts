import type { NudgeKind } from "./supabase/types";

/** Reminder messages. The words in { } are the same ones the database fills in. */
export const NUDGES: Record<NudgeKind, { name: string; words: Record<string, string> }> = {
  tier_close: {
    name: "Close to a tier",
    words: { amount: "2,900 AED", tier: "Silver", perk: "a free feature placement" },
  },
  low_balance: { name: "Low balance", words: { amount: "4,200 AED" } },
  credit_expiring: { name: "Credit expiring", words: { amount: "3,500 AED", date: "14 Mar 2027" } },
  offer_ending: {
    name: "Offer ending",
    words: { percent: "10%", code: "EID10", date: "14 Mar, 18:00" },
  },
};

export const NUDGE_KINDS = Object.keys(NUDGES) as NudgeKind[];

export const isNudgeKind = (value: string): value is NudgeKind => Object.hasOwn(NUDGES, value);

/** The message as a client would see it, with example values. */
export const previewNudge = (kind: NudgeKind, text: string) =>
  text.replace(/\{([^{}]*)\}/g, (found, word) =>
    Object.hasOwn(NUDGES[kind].words, word) ? NUDGES[kind].words[word] : found,
  );

/** The first thing in { } that can't be filled in, or a bracket on its own. */
export function unknownWord(kind: NudgeKind, text: string): string | null {
  return /\{[^{}]*\}|[{}]/.exec(previewNudge(kind, text))?.[0] ?? null;
}
