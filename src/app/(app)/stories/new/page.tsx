import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { Sila } from "@/components/sila";
import { getT, pageTitle } from "@/lib/i18n/server";
import { requireClient } from "@/lib/auth";
import { checkPromo, getStoryOptions } from "@/lib/story-options";
import { isUuid } from "@/lib/uuid";
import { StoryForm } from "./story-form";

export const generateMetadata = pageTitle("Request a story");

/**
 * ?publication= starts a new request, ?draft= finishes a draft, and ?from=
 * copies a story that the outlet didn't publish. ?code= fills in a promo code, and
 * ?free=1 ticks the free feature.
 */
export default async function NewStoryPage({ searchParams }: PageProps<"/stories/new">) {
  const t = await getT();
  const { supabase, profile } = await requireClient();
  const [options, params] = await Promise.all([getStoryOptions(supabase, profile.company.id), searchParams]);

  const sourceId = params.draft ?? params.from;
  let source = null;
  if (sourceId !== undefined) {
    if (!isUuid(sourceId)) notFound();
    const { data, error } = await supabase
      .from("stories")
      .select("*")
      .eq("id", sourceId)
      .eq("company_id", profile.company.id)
      .maybeSingle();
    if (error) throw new Error(`Could not load story: ${error.message}`);
    const fits = params.draft ? data?.status === "draft" : data?.ended_by === "outlet";
    if (!data || !fits) notFound();
    source = data;
  }
  const draft = params.draft ? source : null;
  const typedCode = source?.promo_code ?? params.code;
  const promo = typeof typedCode === "string" && typedCode ? await checkPromo(supabase, typedCode, t) : null;
  const wanted = draft?.publication_id ?? params.publication;

  return (
    <div className="flex flex-col gap-10">
      <h1 className="text-4xl sm:text-5xl">
        {draft ? t("Finish your request") : source ? t("Try another publication") : t("Request a story")}
      </h1>
      <Sila page="new_story" />
      <StoryForm
        // Another link, like one from Sila, starts again with what it fills in.
        key={JSON.stringify(params)}
        {...options}
        storyId={draft?.id ?? randomUUID()}
        replacesStoryId={draft ? draft.replaces_story_id : (source?.id ?? null)}
        promo={promo}
        start={{
          publicationId: options.publications.some(({ id }) => id === wanted) ? String(wanted) : "",
          title: source?.title ?? "",
          description: source?.description ?? "",
          filesUrl: source?.files_url ?? "",
          includedItem: source?.included_item ?? "",
          useFree: params.free === "1",
        }}
      />
    </div>
  );
}
