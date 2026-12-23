import { NextResponse, type NextRequest } from "next/server";
import { applyLanguage } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Pages can't set cookies. The app sends people here when this device still has
 * another language than the one saved with the person, and they go right back.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  if (supabase) await applyLanguage(supabase, { ignoreDevice: true });
  // Never on to another site.
  const asked = new URL(request.url).searchParams.get("back") ?? "/";
  const back = URL.canParse(asked, request.url) ? new URL(asked, request.url) : null;
  const isOurs = back?.origin === new URL(request.url).origin;
  const response = NextResponse.redirect(back && isOurs ? back : new URL("/", request.url));
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
