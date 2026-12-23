"use client";

import { useState } from "react";
import { ReviewForm, SelectField, TextAreaField, TextField } from "@/components/review-form";
import { NUDGES, previewNudge } from "@/lib/nudges";
import type { NudgeKind } from "@/lib/supabase/types";
import { saveNudge } from "../../actions";

type Nudge = { kind: NudgeKind; is_on: boolean; title: string; body: string; version: number };

export function NudgeForm({ nudge }: { nudge: Nudge }) {
  const [title, setTitle] = useState(nudge.title);
  const [body, setBody] = useState(nudge.body);

  return (
    <ReviewForm action={saveNudge}>
      <input type="hidden" name="kind" value={nudge.kind} />
      <input type="hidden" name="version" value={nudge.version} />
      <SelectField name="is_on" label="Send this reminder?" defaultValue={nudge.is_on ? "yes" : "no"}>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </SelectField>
      <TextField
        name="title"
        label="Title"
        maxLength={80}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />
      <TextAreaField
        name="body"
        label="Message"
        maxLength={300}
        value={body}
        onChange={(event) => setBody(event.target.value)}
      />
      <div className="text-sm text-muted">
        <p>These words are filled in for each client:</p>
        <ul className="mt-1">
          {Object.entries(NUDGES[nudge.kind].words).map(([word, example]) => (
            <li key={word}>
              <strong className="text-ink">{`{${word}}`}</strong>, like {example}
            </li>
          ))}
        </ul>
      </div>
      <section aria-label="Preview" className="border border-accent bg-white p-4">
        <p className="text-sm text-muted">Preview with example numbers</p>
        <p className="mt-2 font-semibold break-words">{previewNudge(nudge.kind, title)}</p>
        <p className="break-words">{previewNudge(nudge.kind, body)}</p>
      </section>
      <TextField name="reason" label="Reason for the change" maxLength={500} />
    </ReviewForm>
  );
}
