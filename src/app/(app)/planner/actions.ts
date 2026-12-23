"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireClient } from "@/lib/auth";
import { collectErrors, type FormState } from "@/lib/form";
import type { Phrase } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { isTooMany, TOO_MANY } from "@/lib/limits";
import { checkPlanTexts, MAX_PLAN_STORIES, type PlanStory } from "@/lib/planner";
import { clientProblem } from "@/lib/stories";
import { createServiceClient } from "@/lib/supabase/service";
import { isUuid } from "@/lib/uuid";

const BROKEN: Phrase = "Something went wrong and nothing was requested. Please reload the page and try again.";

/** The amount the client saw is only used to stop when it no longer matches. */
export type SentPlan = { budgetFils: number; stories: (PlanStory & { chargeFils: number })[] };

/** Requests every story of a plan in one database step: all of them, or none. */
export async function requestPlan(_: FormState, plan: SentPlan): Promise<FormState> {
  const t = await getT();
  const { profile } = await requireClient();
  // Anyone can send anything here, whatever the type says.
  const isAmount = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0;
  const stories = Array.isArray(plan?.stories) ? plan.stories : [];
  if (
    !isAmount(plan?.budgetFils) ||
    stories.length < 1 ||
    stories.length > MAX_PLAN_STORIES ||
    !stories.every(
      (story) =>
        isUuid(story?.id) &&
        isUuid(story.publicationId) &&
        typeof story.title === "string" &&
        typeof story.description === "string" &&
        isAmount(story.chargeFils),
    )
  )
    return { error: t(BROKEN) };
  const fieldErrors = checkPlanTexts(stories);
  if (Object.keys(fieldErrors).length) return { fieldErrors: collectErrors(fieldErrors, t) ?? undefined };

  const db = createServiceClient();
  if (!db) return { error: t("Story requests are not switched on yet. Please contact your agency.") };
  if (await isTooMany("story", profile.id)) return { error: t(TOO_MANY) };

  const { data: count, error } = await db.rpc("request_plan", {
    p_user_id: profile.id,
    p_budget_fils: plan.budgetFils,
    p_stories: stories.map((story) => ({
      id: story.id,
      publication_id: story.publicationId,
      title: story.title.trim(),
      description: story.description.trim().replaceAll("\r\n", "\n"),
      expected_charge_fils: story.chargeFils,
    })),
  });
  // Also after an error, so the page shows the newest prices.
  revalidatePath("/", "layout");
  if (error) return { error: `${t(clientProblem(error.message))} ${t("No story was requested.")}` };
  redirect(`/stories?requested=${count}`);
}
