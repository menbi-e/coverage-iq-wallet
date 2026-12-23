"use server";

import { redirect } from "next/navigation";
import { adminAction, BROKEN, checkReason, finish, NO_KEY } from "@/lib/admin-actions";
import { collectErrors, readText, type FormState } from "@/lib/form";
import { isNudgeKind, previewNudge, unknownWord } from "@/lib/nudges";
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

export async function saveNudge(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase, adminId, db, isConfirmed } = await adminAction(formData);
  const kind = readText(formData, "kind");
  if (!isNudgeKind(kind)) return BROKEN;
  if (!db) return NO_KEY;
  const { data: old, error } = await supabase.from("nudge_messages").select("*").eq("kind", kind).single();
  if (error) return BROKEN;

  const next = {
    is_on: readText(formData, "is_on") !== "no",
    title: readText(formData, "title"),
    body: readText(formData, "body"),
  };
  const reason = readText(formData, "reason");
  const checkText = (text: string, max: number) => {
    if (!text) return "Please write something here.";
    if (text.length > max) return `Please use ${max} characters or fewer.`;
    const unknown = unknownWord(kind, text);
    if (unknown) return `We can't fill in ${unknown}. Please use only the words listed below.`;
  };
  const fieldErrors = collectErrors({
    title: checkText(next.title, 80),
    body: checkText(next.body, 300),
    reason: checkReason(reason),
  });
  if (fieldErrors) return { fieldErrors };
  if (next.is_on === old.is_on && next.title === old.title && next.body === old.body)
    return { error: "Nothing is different, so there is nothing to save." };

  if (!isConfirmed)
    return {
      review: {
        title: "Check the reminder",
        lines: [
          ["Sent to clients", next.is_on ? "Yes" : "No"],
          ["Title", previewNudge(kind, next.title)],
          ["Message", previewNudge(kind, next.body)],
        ],
        confirm: "Save this reminder",
      },
    };

  const problem = finish(
    (
      await db.rpc("save_nudge", {
        p_admin_id: adminId,
        p_kind: kind,
        p_version: Number(readText(formData, "version")) || 0,
        p_is_on: next.is_on,
        p_title: next.title,
        p_body: next.body,
        p_reason: reason,
      })
    ).error,
  );
  if (problem) return problem;
  redirect("/admin/rules?saved=1");
}
