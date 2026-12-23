"use client";

import { startTransition, useActionState } from "react";
import { Button } from "@/components/button";
import { Notice } from "@/components/form";
import { useT } from "@/components/language";
import type { Phrase } from "@/lib/i18n";
import { updateEmails } from "./actions";

const CHOICES = {
  email_story_updates: { label: "Story updates", text: "When your story moves forward or goes live." },
  email_reminders: { label: "Reminders", text: "Low balance, credit that expires soon, and rewards you are close to." },
  email_offers: { label: "Offers", text: "When an offer ends soon." },
} as const satisfies Record<string, { label: Phrase; text: Phrase }>;

export function EmailSettings({ saved }: { saved: Record<keyof typeof CHOICES, boolean> }) {
  const t = useT();
  const [state, formAction, pending] = useActionState(updateEmails, {});
  return (
    <form
      // Not action={formAction}: that would put the old choices back.
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
      className="flex flex-col gap-6"
    >
      <div className="border-t border-line">
        {(Object.keys(CHOICES) as (keyof typeof CHOICES)[]).map((name) => (
          <label key={name} className="flex cursor-pointer items-center gap-4 border-b border-line py-4">
            <input
              type="checkbox"
              name={name}
              defaultChecked={saved[name]}
              className="size-6 shrink-0 accent-accent"
            />
            <span>
              <span className="block font-semibold">{t(CHOICES[name].label)}</span>
              <span className="block text-sm text-muted">{t(CHOICES[name].text)}</span>
            </span>
          </label>
        ))}
      </div>
      {state.error && <Notice tone="error">{state.error}</Notice>}
      {state.success && <Notice tone="success">{state.success}</Notice>}
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? t("Saving...") : t("Save email choices")}
      </Button>
    </form>
  );
}
