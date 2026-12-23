import "server-only";
import type { StoryListItem } from "@/components/story-list";
import type { Story } from "./stories";
import type { createClient } from "./supabase/server";

type Supabase = NonNullable<Awaited<ReturnType<typeof createClient>>>;

/** One company's stories, newest first. A draft takes its name from the publication. */
export function queryOwnStories(supabase: Supabase, companyId: string) {
  return supabase
    .from("stories")
    .select("*, publication:publications(name)", { count: "exact" })
    .eq("company_id", companyId)
    .order("created_at", { ascending: false })
    .order("id");
}

export function toListItem(
  story: Story & { publication: { name: string } | null },
): StoryListItem {
  return {
    ...story,
    publication_name: story.publication_name ?? story.publication?.name ?? null,
    date: story.requested_at ?? story.created_at,
  };
}
