import "server-only";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "./auth";
import { readText, type FormState } from "./form";
import { storyProblem } from "./stories";
import { createServiceClient } from "./supabase/service";

export const BROKEN: FormState = {
  error: "Something went wrong. Please reload the page and try again.",
};

/** Checks the admin on the server and reads which step of a ReviewForm this is. */
export async function adminAction(formData: FormData) {
  const { supabase, profile } = await requireAdmin();
  return {
    supabase,
    adminId: profile.id,
    db: createServiceClient(),
    isConfirmed: readText(formData, "step") === "confirm",
    expected: readText(formData, "expected"),
  };
}

export const NO_KEY: FormState = {
  error: "SUPABASE_SECRET_KEY is not set in Vercel, so changes can't be saved.",
};

/** Refreshes every page and turns a database error into plain words. */
export function finish(error: { message: string } | null): FormState | null {
  revalidatePath("/", "layout");
  return error ? { error: storyProblem(error.message) } : null;
}

export function checkReason(reason: string, label = "Please write a reason."): string | undefined {
  if (!reason) return label;
  if (reason.length > 500) return "Please use 500 characters or fewer.";
}
