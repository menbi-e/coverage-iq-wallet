import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseConfig } from "./config";
import type { Database } from "./types";

/** Supabase as the logged-in user. Null if Supabase is not connected yet. */
export async function createClient() {
  // Read cookies first so pages using this are never pre-rendered at build time.
  const cookieStore = await cookies();
  if (!supabaseConfig) return null;

  return createServerClient<Database>(
    supabaseConfig.url,
    supabaseConfig.publishableKey,
    {
      // Show the error page quickly if the database is down, instead of hanging.
      db: { timeout: 5_000, retry: false },
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Pages cannot set cookies. src/proxy.ts refreshes the session.
          }
        },
      },
    },
  );
}
