import { runBackgroundWork } from "@/lib/email/send";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * Vercel calls this once a day (vercel.json), so reminders and retries also go
 * out on days when nobody opens the app. It only does work that is due anyway
 * and says nothing about it, so it doesn't matter who calls it.
 */
export async function GET() {
  await runBackgroundWork();
  return new Response("OK", { headers: { "Cache-Control": "no-store" } });
}
