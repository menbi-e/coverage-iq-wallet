import { NextResponse, type NextRequest } from "next/server";
import { applyLanguage } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

/** Email links land here: confirm the person, log them in, send them on. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const tokenHash = params.get("token_hash");
  const type = params.get("type");
  const code = params.get("code");
  const isReset = type === "recovery" || params.get("next") === "/set-password";

  const supabase = await createClient();
  let confirmed = false;
  if (supabase && tokenHash && (type === "email" || type === "recovery")) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    confirmed = !error;
  } else if (supabase && code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    confirmed = !error;
  }

  if (supabase && confirmed) await applyLanguage(supabase);

  const path = isReset
    ? confirmed ? "/set-password" : "/forgot-password?problem=link"
    : confirmed ? "/home" : "/login?problem=link";
  const response = NextResponse.redirect(new URL(path, request.url));
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
