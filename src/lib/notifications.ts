import "server-only";
import type { createClient } from "./supabase/server";

type Supabase = NonNullable<Awaited<ReturnType<typeof createClient>>>;

/** The client's own unread notifications. Row Level Security picks the company. */
export async function countUnread(supabase: Supabase): Promise<number> {
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);
  if (error) console.error("Could not count notifications", error.message);
  return count ?? 0;
}
