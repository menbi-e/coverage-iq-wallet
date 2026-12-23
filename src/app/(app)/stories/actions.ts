"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireClient } from "@/lib/auth";
import { checkLink, collectErrors, readText, type FormState } from "@/lib/form";
import { storyProblem } from "@/lib/stories";
import { createServiceClient } from "@/lib/supabase/service";
import { isUuid } from "@/lib/uuid";

const NOT_READY = "Story requests are not switched on yet. Please contact your agency.";
const BROKEN = "Something went wrong. Please reload the page and try again.";

export async function requestStory(_: FormState, formData: FormData): Promise<FormState> {
  const { profile } = await requireClient();
  const title = readText(formData, "title");
  const description = readText(formData, "description").replaceAll("\r\n", "\n");
  const filesUrl = readText(formData, "files_url");
  const publicationId = readText(formData, "publication_id");
  const storyId = readText(formData, "story_id");
  const replacesId = readText(formData, "replaces_story_id");
  const included = readText(formData, "included_item");

  const fieldErrors = collectErrors({
    publication_id: isUuid(publicationId) ? undefined : "Please choose a publication.",
    title: !title
      ? "Please enter a title."
      : title.length > 100
        ? "Please use 100 characters or fewer."
        : undefined,
    description: !description
      ? "Please describe your story in a few words."
      : description.length > 1000
        ? "Please use 1,000 characters or fewer."
        : undefined,
    files_url: filesUrl ? checkLink(filesUrl) : undefined,
  });
  if (fieldErrors) return { fieldErrors };
  if (!isUuid(storyId) || (replacesId && !isUuid(replacesId))) return { error: BROKEN };

  const db = createServiceClient();
  if (!db) return { error: NOT_READY };

  // The database works out the price, discount and hold itself. The amount the
  // person saw is only used to stop if it no longer matches.
  const { data: story, error } = await db.rpc("request_story", {
    p_user_id: profile.id,
    p_story_id: storyId,
    p_publication_id: publicationId,
    p_title: title,
    p_description: description,
    p_files_url: filesUrl || null,
    p_included_item: included === "press_release" || included === "bio" ? included : null,
    p_replaces_story_id: replacesId || null,
    p_expected_charge_fils: Number(readText(formData, "expected_charge")) || 0,
  });
  // Also after an error, so the page shows the newest price.
  revalidatePath("/", "layout");
  if (error) return { error: storyProblem(error.message) };
  redirect(`/stories/${story.id}`);
}

type ClientAction = "cancel_story" | "delete_draft" | "keep_credit" | "refund";

async function runClientAction(action: ClientAction, formData: FormData): Promise<FormState> {
  const { profile } = await requireClient();
  const storyId = readText(formData, "story_id");
  if (!isUuid(storyId)) return { error: BROKEN };
  const db = createServiceClient();
  if (!db) return { error: NOT_READY };

  const who = { p_user_id: profile.id, p_story_id: storyId };
  const { error } =
    action === "cancel_story" || action === "delete_draft"
      ? await db.rpc(action, who)
      : await db.rpc("choose_after_not_published", { ...who, p_choice: action });
  revalidatePath("/", "layout");
  return error ? { error: storyProblem(error.message) } : {};
}

export async function cancelStory(_: FormState, formData: FormData): Promise<FormState> {
  return runClientAction("cancel_story", formData);
}

export async function deleteDraft(_: FormState, formData: FormData): Promise<FormState> {
  const state = await runClientAction("delete_draft", formData);
  if (state.error) return state;
  redirect("/stories");
}

export async function keepCredit(_: FormState, formData: FormData): Promise<FormState> {
  return runClientAction("keep_credit", formData);
}

export async function askForRefund(_: FormState, formData: FormData): Promise<FormState> {
  return runClientAction("refund", formData);
}
