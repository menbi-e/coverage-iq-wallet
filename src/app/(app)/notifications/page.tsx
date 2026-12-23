import type { Metadata } from "next";
import { ButtonLink } from "@/components/button";
import { ActionForm } from "@/components/form";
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

  const [{ data, count, error }, unread] = await Promise.all([
    supabase
      .from("notifications")
      .select("*, story:stories(title, publication_name)", { count: "exact" })
      .eq("company_id", profile.company.id)
      .order("id", { ascending: false })
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    countUnread(supabase),
  ]);
  // PGRST103: a page after the last one.
  if (error && error.code !== "PGRST103")
    throw new Error(`Could not load notifications: ${error.message}`);
  const notifications = data ?? [];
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
            const { title, text } = notificationText(
              item.kind,
              item.story?.publication_name ?? "the publication",
              item.amount_fils,
            );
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
                    <TextLink href="/transactions">See transactions</TextLink>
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
            We&apos;ll tell you here when a story moves forward or your credit changes because of it.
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
