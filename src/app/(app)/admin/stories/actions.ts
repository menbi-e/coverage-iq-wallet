"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { checkLink, readText, type FormState } from "@/lib/form";
import { storyProblem } from "@/lib/stories";
import { createServiceClient } from "@/lib/supabase/service";
import { isUuid } from "@/lib/uuid";

type Db = NonNullable<ReturnType<typeof createServiceClient>>;

/** Checks the admin and the id, runs one change, and refreshes every page. */
async function run(
  formData: FormData,
  change: (db: Db, adminId: string, id: string) => PromiseLike<{ error: { message: string } | null }>,
  success: string,
): Promise<FormState> {
  const { profile } = await requireAdmin();
  const id = readText(formData, "id");
  if (!isUuid(id)) return { error: "Something went wrong. Please reload the page and try again." };
  const db = createServiceClient();
  if (!db) return { error: "SUPABASE_SECRET_KEY is not set in Vercel, so changes can't be saved." };

  const { error } = await change(db, profile.id, id);
  revalidatePath("/", "layout");
  return error ? { error: storyProblem(error.message) } : { success };
}

/** `to` is the step the button named, so clicking twice can't skip a step. */
export async function moveForward(_: FormState, formData: FormData): Promise<FormState> {
  const to = readText(formData, "to");
  const liveUrl = readText(formData, "live_url");
  if (to === "live") {
    const problem = checkLink(liveUrl, { httpsOnly: true });
    if (problem) return { fieldErrors: { live_url: problem }, values: { live_url: liveUrl } };
  }
  return run(
    formData,
    (db, adminId, id) =>
      db.rpc("advance_story", {
        p_admin_id: adminId,
        p_story_id: id,
        p_to: to,
        p_live_url: to === "live" ? liveUrl : null,
      }),
    "Saved. The client has been notified.",
  );
}

export async function closeStory(_: FormState, formData: FormData): Promise<FormState> {
  const reason = readText(formData, "reason");
  if (!reason) return { fieldErrors: { reason: "Please write a reason." } };
  return run(
    formData,
    (db, adminId, id) =>
      db.rpc("close_story", {
        p_admin_id: adminId,
        p_story_id: id,
        p_ended_by: readText(formData, "ended_by"),
        p_reason: reason.slice(0, 500),
      }),
    "Saved. The full amount went back to the client.",
  );
}

export async function answerRefund(_: FormState, formData: FormData): Promise<FormState> {
  const note = readText(formData, "note");
  if (!note) return { fieldErrors: { note: "Please write an answer for the client." } };
  return run(
    formData,
    (db, adminId, id) =>
      db.rpc("handle_refund_request", {
        p_admin_id: adminId,
        p_request_id: id,
        p_note: note.slice(0, 500),
      }),
    "Saved. The client has been notified.",
  );
}
