import type { Phrase } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import type { NudgeKind } from "@/lib/supabase/types";
import { TextLink } from "./text-link";

const LINKS: Record<NudgeKind, { href: string; label: Phrase }> = {
  tier_close: { href: "/rewards", label: "See your rewards" },
  low_balance: { href: "/topup", label: "Top up" },
  credit_expiring: { href: "/publications", label: "See publications" },
  offer_ending: { href: "/home", label: "See the offer" },
};

const NO_KIND = { href: "/transactions", label: "See transactions" } as const;

/** Where a reminder leads. Without one it was about credit only. */
export async function NudgeLink({ kind }: { kind: NudgeKind | null }) {
  const t = await getT();
  const { href, label } = kind ? LINKS[kind] : NO_KIND;
  return <TextLink href={href}>{t(label)}</TextLink>;
}
