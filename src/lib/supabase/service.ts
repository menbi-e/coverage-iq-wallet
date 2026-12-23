import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseConfig } from "./config";
import type { Database } from "./types";

/**
 * Supabase with the secret key. It is the only thing that can change a balance
 * or a story, and must never reach the browser. Always check who is asking
 * first. Null if the key is not set.
 */
export function createServiceClient() {
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!secretKey || !supabaseConfig) return null;
  return createClient<Database>(supabaseConfig.url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { timeout: 10_000, retry: false },
  });
}
