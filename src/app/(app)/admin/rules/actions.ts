"use server";

import { redirect } from "next/navigation";
import { adminAction, BROKEN, checkReason, finish, NO_KEY } from "@/lib/admin-actions";
import { readText, type FormState } from "@/lib/form";
import { previewRules, readRules } from "@/lib/rules";

export async function saveRules(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase, adminId, db, isConfirmed } = await adminAction(formData);
  if (!db) return NO_KEY;
  const { data: current, error } = await supabase.from("settings").select("*").single();
  if (error) return BROKEN;
  if (String(current.version) !== readText(formData, "version"))
    return { error: "Someone else just changed the rules. Please reload the page and try again." };

  const { next, changes, errors } = readRules((name) => readText(formData, name), current);
  const reason = readText(formData, "reason");
  const reasonProblem = checkReason(reason);
  if (errors || reasonProblem)
    return { fieldErrors: { ...errors, ...(reasonProblem && { reason: reasonProblem }) } };
  if (!Object.keys(changes).length) return { error: "Nothing is different, so there is nothing to save." };

  if (!isConfirmed)
    return {
      review: { title: "Check the effect", ...previewRules(current, next), confirm: "Save these rules" },
    };

  const problem = finish(
    (
      await db.rpc("update_rules", {
        p_admin_id: adminId,
        p_version: current.version,
        p_changes: changes,
        p_reason: reason,
      })
    ).error,
  );
  if (problem) return problem;
  redirect("/admin/rules?saved=1");
}
