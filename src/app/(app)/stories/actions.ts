"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireClient } from "@/lib/auth";
import { checkLink, collectErrors, readText, type FormState } from "@/lib/form";
import { isTooMany, TOO_MANY } from "@/lib/limits";
import { formatAed } from "@/lib/money";
import { storyProblem, type PromoCheck } from "@/lib/stories";
import { checkPromo } from "@/lib/story-options";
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

  if (await isTooMany("story", profile.id)) return { error: TOO_MANY };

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
    p_promo_code: readText(formData, "promo_code") || null,
    p_use_free_feature: readText(formData, "use_free_feature") === "yes",
  });
  // Also after an error, so the page shows the newest price.
  revalidatePath("/", "layout");
  if (error) return { error: storyProblem(error.message) };
  redirect(`/stories/${story.id}`);
}

/** For the Apply button. Using a code happens only when the request is sent. */
export async function applyPromo(code: string): Promise<PromoCheck> {
  const { supabase, profile } = await requireClient();
  if (await isTooMany("promo", profile.id))
    return { code: String(code).slice(0, 40), bps: 0, problem: TOO_MANY };
  return checkPromo(supabase, String(code));
}

type ClientAction = "cancel_story" | "delete_draft" | "keep_credit" | "refund";

async function runClientAction(action: ClientAction, formData: FormData): Promise<FormState> {
  const { profile } = await requireClient();
  const storyId = readText(formData, "story_id");
  if (!isUuid(storyId)) return { error: BROKEN };
  const db = createServiceClient();
  if (!db) return { error: NOT_READY };

  if (await isTooMany("story_change", profile.id)) return { error: TOO_MANY };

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

/** Two steps, so the client sees first which bonus they would lose. */
export async function askForRefund(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireClient();
  const storyId = readText(formData, "story_id");
  if (!isUuid(storyId)) return { error: BROKEN };
  const [{ data, error }, invite] = await Promise.all([
    supabase.rpc("my_refund_preview", { p_story_id: storyId }).single(),
    supabase.rpc("refund_invite_credit", { p_story_id: storyId }),
  ]);
  if (error || invite.error) return { error: BROKEN };
  const inviteFils = invite.data;
  if (data.paid_fils === 0)
    return { error: "There is no unused paid credit left to refund for this story." };

  const expected = `${data.paid_fils} ${data.bonus_fils} ${inviteFils}`;
  // Also shown again when the amounts changed after the first look.
  if (readText(formData, "step") !== "confirm" || readText(formData, "expected") !== expected)
    return {
      review: {
        title: "Before you ask",
        lines: [
          ["Credit you give back", formatAed(data.paid_fils)],
          ["VAT you get back", formatAed(data.vat_fils)],
          ["Back to your card", formatAed(data.paid_fils + data.vat_fils)],
          ["Bonus you lose", data.bonus_fils ? formatAed(data.bonus_fils) : "None"],
          ...(inviteFils ? [["Invite reward you lose", formatAed(inviteFils)] as [string, string]] : []),
        ],
        warnings: [
          ...(data.bonus_fils
            ? [
                `If the agency approves, your ${formatAed(data.bonus_fils)} of unused bonus from that top-up will be removed. You can't get it back.`,
              ]
            : []),
          ...(inviteFils
            ? [`Your ${formatAed(inviteFils)} of unused invite reward will be removed too, because it came with that top-up.`]
            : []),
          "These are the amounts now. Your credit stays in your wallet until the agency answers.",
        ],
        confirm: data.bonus_fils
          ? `Ask, and lose ${formatAed(data.bonus_fils)} bonus`
          : "Ask for a refund",
        expected,
      },
    };
  return runClientAction("refund", formData);
}
