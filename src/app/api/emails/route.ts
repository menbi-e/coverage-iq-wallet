import { runBackgroundWork } from "@/lib/email/send";
import { isTooMany } from "@/lib/limits";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * Vercel calls this once a day (vercel.json), so reminders and retries also go
 * out on days when nobody opens the app. It only does work that is due anyway
 * and says nothing about it, so it doesn't matter who calls it.
 */
export async function GET() {
  if (await isTooMany("emails", "everyone")) return new Response("Too many tries", { status: 429 });
  await runBackgroundWork();
  return new Response("OK", { headers: { "Cache-Control": "no-store" } });
}
