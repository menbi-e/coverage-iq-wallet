import { ButtonLink } from "@/components/button";
import { ActionForm } from "@/components/form";
import { NudgeLink } from "@/components/nudge-link";
import { TextLink } from "@/components/text-link";
import { Sila } from "@/components/sila";
import { getT, pageTitle } from "@/lib/i18n/server";
import { requireClient } from "@/lib/auth";
import { countUnread, queryNotifications, showNotifications } from "@/lib/notifications";
import { markAsRead } from "./actions";

export const generateMetadata = pageTitle("Notifications");

const PAGE_SIZE = 25;

export default async function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  const t = await getT();
  const { supabase, profile } = await requireClient();
  const params = await searchParams;
  const page = Math.min(Math.max(Math.trunc(Number(params.page)) || 1, 1), 100_000);

  const [{ data, count, error }, unread, nudges] = await Promise.all([
    queryNotifications(supabase, profile.company.id).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    countUnread(supabase),
    supabase.rpc("my_nudges"),
  ]);
  if (nudges.error) throw new Error(`Could not load reminders: ${nudges.error.message}`);
  // PGRST103: a page after the last one.
  if (error && error.code !== "PGRST103")
    throw new Error(`Could not load notifications: ${error.message}`);
  const notifications = showNotifications(data ?? [], nudges.data, t);
  const hasNext = page * PAGE_SIZE < (count ?? 0);

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="text-4xl sm:text-5xl">{t("Notifications")}</h1>
          <p className="mt-4 text-muted">{unread > 0 ? t.n("unread", unread) : t("You're up to date.")}</p>
        </div>
        {unread > 0 && (
          <ActionForm
            action={markAsRead}
            submitLabel={t("Mark all as read")}
            pendingLabel={t("Saving...")}
            submitVariant="outline"
          />
        )}
      </div>

      <Sila page="notifications" />
      {notifications.length > 0 ? (
        <ul className="border-t border-line">
          {notifications.map((item) => {
            const { title, text } = item;
            return (
              <li
                key={item.id}
                className={`flex flex-col gap-4 border-s-4 border-b border-b-line py-5 ps-5 sm:flex-row sm:items-start sm:justify-between ${
                  item.read_at ? "border-s-transparent" : "border-s-accent bg-white"
                }`}
              >
                <div className="min-w-0">
                  <h2 className="text-lg">
                    {title}
                    {!item.read_at && <span className="ms-2 inline-block text-sm text-accent">{t("New")}</span>}
                  </h2>
                  <p>{text}</p>
                  <p className="text-sm break-words text-muted">
                    {item.story ? (
                      <>
                        <bdi>{item.story.title}</bdi>
                        {t.list(["", t.dateTime(item.created_at)])}
                      </>
                    ) : (
                      t.dateTime(item.created_at)
                    )}
                  </p>
                  {item.story_id ? (
                    <TextLink href={`/stories/${item.story_id}`}>{t("See story")}</TextLink>
                  ) : (
                    <NudgeLink kind={item.nudge_kind} />
                  )}
                </div>
                {!item.read_at && (
                  <div className="shrink-0 pe-5">
                    <ActionForm
                      action={markAsRead}
                      submitLabel={t("Mark as read")}
                      pendingLabel={t("Saving...")}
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
          <h2 className="text-2xl">{page > 1 ? t("Nothing more") : t("No notifications yet")}</h2>
          <p className="mt-4 max-w-xl text-muted">
            {t("We'll tell you here when a story moves forward, your credit changes or something needs your attention.")}
          </p>
        </section>
      )}

      {(page > 1 || hasNext) && (
        <nav aria-label={t("Notification list")} className="flex flex-wrap gap-4">
          {page > 1 && (
            <ButtonLink
              variant="outline"
              href={page > 2 ? `/notifications?page=${page - 1}` : "/notifications"}
            >
              {t("Newer")}
            </ButtonLink>
          )}
          {hasNext && (
            <ButtonLink variant="outline" href={`/notifications?page=${page + 1}`}>
              {t("Older")}
            </ButtonLink>
          )}
        </nav>
      )}
    </div>
  );
}
