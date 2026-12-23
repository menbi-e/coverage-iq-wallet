import type { NudgeKind } from "@/lib/supabase/types";
import { TextLink } from "./text-link";

const LINKS: Record<NudgeKind, { href: string; label: string }> = {
  tier_close: { href: "/rewards", label: "See your rewards" },
  low_balance: { href: "/topup", label: "Top up" },
  credit_expiring: { href: "/publications", label: "See publications" },
  offer_ending: { href: "/home", label: "See the offer" },
};

/** Where a reminder leads. Without one it was about credit only. */
export function NudgeLink({ kind }: { kind: NudgeKind | null }) {
  const { href, label } = kind ? LINKS[kind] : { href: "/transactions", label: "See transactions" };
  return <TextLink href={href}>{label}</TextLink>;
}
