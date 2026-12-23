import Link from "next/link";
import { getT } from "@/lib/i18n/server";
import { statusLabel, type Story } from "@/lib/stories";

export type StoryListItem = Pick<
  Story,
  "id" | "title" | "status" | "ended_by" | "publication_name" | "charge_fils"
> & { date: string; companyName?: string; isPriority?: boolean };

export async function StoryList({ stories, basePath }: { stories: StoryListItem[]; basePath: string }) {
  const t = await getT();
  return (
    <ul className="border-t border-line">
      {stories.map((story) => (
        <li key={story.id} className="border-b border-line">
          <Link
            href={`${basePath}/${story.id}`}
            className="flex min-h-11 items-start justify-between gap-6 py-5 hover:bg-white"
          >
            <span className="min-w-0">
              <span className="block font-semibold break-words underline-offset-4"><bdi>{story.title}</bdi></span>
              <span className="block break-words text-muted">
                <bdi>{[story.companyName, story.publication_name].filter(Boolean).join(", ")}</bdi>
              </span>
              <span className="block text-sm text-muted">{t.date(story.date)}</span>
              {story.isPriority && <PriorityTag />}
            </span>
            <span className="shrink-0 text-end">
              <StatusTag story={story} />
              {story.charge_fils !== null && (
                <span className="mt-2 block text-sm text-muted">
                  {story.charge_fils === 0 ? t("Free feature") : t.aed(story.charge_fils)}
                </span>
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export async function PriorityTag() {
  const t = await getT();
  return (
    <span className="mt-2 inline-block border border-accent px-2 py-1 text-sm font-semibold text-accent">
      {t("Priority pitching")}
    </span>
  );
}

export async function StatusTag({ story }: { story: Pick<Story, "status" | "ended_by"> }) {
  const t = await getT();
  const color =
    story.status === "live"
      ? "border-ok text-ok"
      : story.status === "cancelled"
        ? "border-line text-muted"
        : "border-ink";
  return (
    <span className={`inline-block border px-2 py-1 text-sm font-semibold ${color}`}>
      {t(statusLabel(story))}
    </span>
  );
}
