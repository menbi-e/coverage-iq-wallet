import type { Metadata } from "next";
import { ButtonLink } from "@/components/button";
import { ActionForm } from "@/components/form";
import { NudgeLink } from "@/components/nudge-link";
import { TextLink } from "@/components/text-link";
import { requireClient } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { countUnread } from "@/lib/notifications";
import { notificationText } from "@/lib/stories";
import { markAsRead } from "./actions";

export const metadata: Metadata = { title: "Notifications" };

const PAGE_SIZE = 25;

export default async function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  const { supabase, profile } = await requireClient();
  const params = await searchParams;
  const page = Math.min(Math.max(Math.trunc(Number(params.page)) || 1, 1), 100_000);

  const [{ data, count, error }, unread, nudges] = await Promise.all([
    supabase
      .from("notifications")
      .select("*, story:stories(title, publication_name, free_feature_tier)", { count: "exact" })
      .eq("company_id", profile.company.id)
      .order("id", { ascending: false })
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    countUnread(supabase),
    supabase.rpc("my_nudges"),
  ]);
  if (nudges.error) throw new Error(`Could not load reminders: ${nudges.error.message}`);
  // PGRST103: a page after the last one.
  if (error && error.code !== "PGRST103")
    throw new Error(`Could not load notifications: ${error.message}`);
  // Reminders have no text of their own: the amounts are always the ones of now.
  // One that just stopped being true is left out.
  const notifications = (data ?? []).flatMap((item) => {
    if (item.kind !== "nudge") {
      const outlet = item.story?.publication_name ?? "the publication";
      return [{ ...item, ...notificationText(item.kind, outlet, item.amount_fils, item.story?.free_feature_tier != null) }];
    }
    const nudge = nudges.data.find(({ kind, key }) => kind === item.nudge_kind && key === item.nudge_key);
    return nudge ? [{ ...item, title: nudge.title, text: nudge.body }] : [];
  });
  const hasNext = page * PAGE_SIZE < (count ?? 0);

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="text-4xl sm:text-5xl">Notifications</h1>
          <p className="mt-4 text-muted">{unread > 0 ? `${unread} unread` : "You're up to date."}</p>
        </div>
        {unread > 0 && (
          <ActionForm
            action={markAsRead}
            submitLabel="Mark all as read"
            pendingLabel="Saving..."
            submitVariant="outline"
          />
        )}
      </div>

      {notifications.length > 0 ? (
        <ul className="border-t border-line">
          {notifications.map((item) => {
            const { title, text } = item;
            return (
              <li
                key={item.id}
                className={`flex flex-col gap-4 border-b border-l-4 border-b-line py-5 pl-5 sm:flex-row sm:items-start sm:justify-between ${
                  item.read_at ? "border-l-transparent" : "border-l-accent bg-white"
                }`}
              >
                <div className="min-w-0">
                  <h2 className="text-lg">
                    {title}
                    {!item.read_at && <span className="ml-2 text-sm text-accent">New</span>}
                  </h2>
                  <p>{text}</p>
                  <p className="text-sm break-words text-muted">
                    {item.story && `${item.story.title}, `}
                    {formatDateTime(item.created_at)}
                  </p>
                  {item.story_id ? (
                    <TextLink href={`/stories/${item.story_id}`}>See story</TextLink>
                  ) : (
                    <NudgeLink kind={item.nudge_kind} />
                  )}
                </div>
                {!item.read_at && (
                  <div className="shrink-0 pr-5">
                    <ActionForm
                      action={markAsRead}
                      submitLabel="Mark as read"
                      pendingLabel="Saving..."
                      submitVariant="outline"
                    >
                      <input type="hidden" name="id" value={item.id} />
                    </ActionForm>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <section className="border border-line p-6 sm:p-10">
          <h2 className="text-2xl">{page > 1 ? "Nothing more" : "No notifications yet"}</h2>
          <p className="mt-4 max-w-xl text-muted">
            We&apos;ll tell you here when a story moves forward, your credit changes or something needs your attention.
          </p>
        </section>
      )}

      {(page > 1 || hasNext) && (
        <nav aria-label="Notification list" className="flex flex-wrap gap-4">
          {page > 1 && (
            <ButtonLink
              variant="outline"
              href={page > 2 ? `/notifications?page=${page - 1}` : "/notifications"}
            >
              Newer
            </ButtonLink>
          )}
          {hasNext && (
            <ButtonLink variant="outline" href={`/notifications?page=${page + 1}`}>
              Older
            </ButtonLink>
          )}
        </nav>
      )}
    </div>
  );
}
