"use server";

import { requireClient } from "../auth";
import { getT } from "../i18n/server";
import { isTooMany, TOO_MANY } from "../limits";
import { answer, readContext } from "./answer";
import { loadSila } from "./data";
import type { Answer } from "./questions";

export type Reply = { answer: Answer; error?: never } | { error: string; answer?: never };

/**
 * One question, one answer. It only reads. The question isn't saved or logged
 * anywhere, and the browser only sends it back as the few checked fields of `context`.
 */
export async function askSila(question: unknown, context: unknown): Promise<Reply> {
  const t = await getT();
  const client = await requireClient();
  if (typeof question !== "string" || !question.trim() || question.length > 300)
    return { error: t("Please write a short question.") };
  if (await isTooMany("guide", client.profile.id)) return { error: t(TOO_MANY) };
  try {
    const data = await loadSila(client);
    if (!data) return { error: t("I'm turned off. You can turn me on again on the Account page.") };
    return { answer: answer(question, data, readContext(context, data.publications), t) };
  } catch (error) {
    console.error("Sila could not answer", error instanceof Error ? error.message : "");
    return { error: t("I can't look that up right now. Please try again.") };
  }
}
