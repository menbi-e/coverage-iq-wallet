import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseConfig } from "@/lib/supabase/config";

const PRIVATE_PATHS = [
  "/home",
  "/publications",
  "/planner",
  "/stories",
  "/rewards",
  "/topup",
  "/transactions",
  "/receipts",
  "/notifications",
  "/account",
  "/admin",
];
const LOGGED_OUT_PATHS = ["/", "/login", "/signup"];

/** Only our own scripts run, and no other site can put ours in a frame. */
function contentPolicy(nonce: string) {
  const isDev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // React writes a few sizes, like the progress bar, as inline styles.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self' https://checkout.stripe.com",
    "frame-ancestors 'none'",
  ].join("; ");
}

/**
 * Keeps the login session fresh and redirects early. Every private page also
 * checks the user itself (src/lib/auth.ts); this is not the only guard.
 */
export async function proxy(request: NextRequest) {
  const policy = contentPolicy(btoa(crypto.randomUUID()));
  // Next.js reads the nonce from here and puts it on its own scripts.
  request.headers.set("Content-Security-Policy", policy);
  // The app layout uses this to send people back after setting their language.
  request.headers.set("x-path", request.nextUrl.pathname + request.nextUrl.search);
  const proceed = () => {
    const next = NextResponse.next({ request: { headers: request.headers } });
    next.headers.set("Content-Security-Policy", policy);
    return next;
  };
  let response = proceed();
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
            response = proceed();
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
  matcher: ["/((?!_next/|fonts/|api/|auth/confirm|favicon.ico$).*)"],
};
