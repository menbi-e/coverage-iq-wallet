"use server";

import { revalidatePath } from "next/cache";
import { requireClient } from "@/lib/auth";
import { readText, type FormState } from "@/lib/form";

/** Marks one notification as read, or all of them when no id is sent. */
export async function markAsRead(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireClient();
  const id = readText(formData, "id");
  if (id && !/^\d{1,15}$/.test(id)) return { error: "Please reload the page and try again." };

  let update = supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .is("read_at", null);
  if (id) update = update.eq("id", Number(id));
  const { error } = await update;
  if (error) {
    console.error("Could not mark as read", error.message);
    return { error: "We couldn't save that. Please try again." };
  }
  revalidatePath("/", "layout");
  return {};
}
