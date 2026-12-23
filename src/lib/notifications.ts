import "server-only";
import type { T } from "./i18n";
import { madeText } from "./i18n/made";
import { notificationText } from "./stories";
import type { createClient } from "./supabase/server";
import type { Database } from "./supabase/types";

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

/** One company's notifications, newest first. */
export const queryNotifications = (supabase: Supabase, companyId: string) =>
  supabase
    .from("notifications")
    .select("*, story:stories(title, publication_name, free_feature_tier)", { count: "exact" })
    .eq("company_id", companyId)
    .order("id", { ascending: false });

type Notifications = NonNullable<Awaited<ReturnType<typeof queryNotifications>>["data"]>;

/**
 * Adds the words. Reminders have no text of their own: the amounts are always
 * the ones of now. One that just stopped being true is left out.
 */
export const showNotifications = (
  notifications: Notifications,
  nudges: Database["public"]["Functions"]["my_nudges"]["Returns"],
  t: T,
) =>
  notifications.flatMap((item) => {
    if (item.kind !== "nudge") {
      const outlet = item.story?.publication_name ?? t("the publication");
      const isFree = item.story?.free_feature_tier != null;
      return [{ ...item, ...notificationText(item.kind, outlet, item.amount_fils, isFree, t) }];
    }
    const nudge = nudges.find(({ kind, key }) => kind === item.nudge_kind && key === item.nudge_key);
    return nudge ? [{ ...item, title: madeText(nudge.title, t), text: madeText(nudge.body, t) }] : [];
  });
