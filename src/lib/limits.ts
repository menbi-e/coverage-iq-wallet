import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import type { Phrase } from "./i18n";
import { createServiceClient } from "./supabase/service";

export const TOO_MANY: Phrase =  "Too many tries. Please wait a few minutes and try again.";

/** What is limited: how many times, in how many minutes. */
const LIMITS = {
  // For one email from one internet address, so nobody can lock out someone else.
  login: [10, 15],
  // For everyone behind one internet address, like an office.
  login_address: [60, 15],
  signup: [10, 60],
  reset_email: [5, 60],
  reset_address: [20, 60],
  topup: [15, 10],
  story: [20, 10],
  story_change: [40, 10],
  promo: [40, 10],
  export: [20, 10],
  emails: [20, 10],
  guide: [60, 10],
} as const;

/**
 * Counts one try and says if it is too many. Without the secret key or with a
 * problem in the database it lets people through: the limit must never be the
 * reason that nobody can log in. Supabase has its own limits on top.
 */
export async function isTooMany(limit: keyof typeof LIMITS, who: string): Promise<boolean> {
  const db = createServiceClient();
  if (!db) return false;
  const [max, minutes] = LIMITS[limit];
  const hash = createHash("sha256").update(who.trim().toLowerCase()).digest("hex");
  try {
    const { data, error } = await db.rpc("count_try", {
      p_key: `${limit}:${hash}`,
      p_max: max,
      p_seconds: minutes * 60,
    });
    if (error) throw new Error(error.message);
    return data === false;
  } catch (error) {
    console.error("Could not check a limit", limit, error instanceof Error ? error.message : "");
    return false;
  }
}

/** Vercel writes this header itself, so visitors can't make one up. */
export async function visitorAddress(): Promise<string> {
  return (await headers()).get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}
