import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseConfig } from "@/lib/supabase/config";

const PRIVATE_PATHS = [
  "/home",
  "/publications",
  "/stories",
  "/rewards",
  "/topup",
  "/transactions",
  "/receipts",
  "/notifications",
  "/account",
  "/admin",
];
const LOGGED_OUT_PATHS = ["/login", "/signup"];

/**
 * Keeps the login session fresh and redirects early. Every private page also
 * checks the user itself (src/lib/auth.ts); this is not the only guard.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  let loggedIn = false;

  if (supabaseConfig) {
    const supabase = createServerClient(
      supabaseConfig.url,
      supabaseConfig.publishableKey,
      {
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll(cookiesToSet, headers) {
            for (const { name, value } of cookiesToSet) {
              request.cookies.set(name, value);
            }
            response = NextResponse.next({ request });
            for (const { name, value, options } of cookiesToSet) {
              response.cookies.set(name, value, options);
            }
            for (const [key, value] of Object.entries(headers)) {
              response.headers.set(key, value);
            }
          },
        },
      },
    );
    const { data } = await supabase.auth.getClaims();
    loggedIn = Boolean(data?.claims);
  }

  const { pathname } = request.nextUrl;
  const isPrivate = PRIVATE_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );

  if (isPrivate && !loggedIn) return redirectTo("/login");
  if (loggedIn && LOGGED_OUT_PATHS.includes(pathname)) return redirectTo("/home");
  return response;

  function redirectTo(path: string) {
    const redirect = NextResponse.redirect(new URL(path, request.url));
    // Keep any session cookies that were just refreshed or cleared.
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    redirect.headers.set("Cache-Control", "private, no-store");
    return redirect;
  }
}

export const config = {
  matcher: ["/((?!_next/|api/|auth/confirm|.*\\.(?:ico|svg|png|jpg|txt|xml)$).*)"],
};
