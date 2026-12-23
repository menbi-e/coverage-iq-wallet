import { ButtonLink } from "@/components/button";
import { Notice } from "@/components/form";
import { StoryList } from "@/components/story-list";
import { Sila } from "@/components/sila";
import { getT, pageTitle } from "@/lib/i18n/server";
import { requireClient } from "@/lib/auth";
import { queryOwnStories, toListItem } from "@/lib/own-stories";

export const generateMetadata = pageTitle("My stories");

const PAGE_SIZE = 25;

export default async function StoriesPage({ searchParams }: PageProps<"/stories">) {
  const t = await getT();
  const { supabase, profile } = await requireClient();
  const params = await searchParams;
  const page = Math.min(Math.max(Math.trunc(Number(params.page)) || 1, 1), 100_000);
  const { data, count, error } = await queryOwnStories(supabase, profile.company.id).range(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE - 1,
  );
  // PGRST103: a page after the last one.
  if (error && error.code !== "PGRST103") throw new Error(`Could not load stories: ${error.message}`);
  const stories = data ?? [];
  const sent = /^[1-5]$/.exec(String(params.requested ?? ""));
  const hasNext = page * PAGE_SIZE < (count ?? 0);

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <h1 className="text-4xl sm:text-5xl">{t("My stories")}</h1>
        {stories.length > 0 && <ButtonLink href="/publications">{t("Request a story")}</ButtonLink>}
      </div>
      {sent && (
        <Notice tone="success">
          {t.n("stories_requested", Number(sent[0]))} {t("No credit is taken until a story is live.")}
        </Notice>
      )}
      <Sila page="stories" />
      {stories.length > 0 ? (
        <StoryList stories={stories.map(toListItem)} basePath="/stories" />
      ) : (
        <section className="border border-line p-6 sm:p-10">
          <h2 className="text-2xl">{page > 1 ? t("No more stories") : t("No stories yet")}</h2>
          <p className="mt-4 max-w-xl text-muted">
            {page > 1
              ? t("You have reached the end of the list.")
              : t("Choose a publication and tell us your story. No credit is taken until your story is live.")}
          </p>
          {page === 1 && (
            <ButtonLink href="/publications" className="mt-8 w-full sm:w-auto">
              {t("See publications")}
            </ButtonLink>
          )}
        </section>
      )}
      {(page > 1 || hasNext) && (
        <nav aria-label={t("Story list")} className="flex flex-wrap gap-4">
          {page > 1 && (
            <ButtonLink variant="outline" href={page > 2 ? `/stories?page=${page - 1}` : "/stories"}>
              {t("Previous")}
            </ButtonLink>
          )}
          {hasNext && (
            <ButtonLink variant="outline" href={`/stories?page=${page + 1}`}>
              {t("Next")}
            </ButtonLink>
          )}
        </nav>
      )}
    </div>
  );
}
