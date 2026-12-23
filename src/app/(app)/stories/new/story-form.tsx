"use client";

import { startTransition, useActionState, useState, type ReactNode } from "react";
import { AmountRow } from "@/components/amount-row";
import { Button } from "@/components/button";
import { Notice } from "@/components/form";
import { INPUT } from "@/components/input-style";
import { formatAed, type MoneyRules } from "@/lib/money";
import { discountWhy, quoteStory, TIERS, type Publication, type StoryTerms } from "@/lib/stories";
import { requestStory } from "../actions";

type Values = {
  publicationId: string;
  title: string;
  description: string;
  filesUrl: string;
  includedItem: string;
};

export function StoryForm({
  storyId,
  replacesStoryId,
  start,
  wallet,
  rules,
  terms,
  publications,
}: {
  storyId: string;
  replacesStoryId: string | null;
  start: Values;
  wallet: { ready_fils: number };
  rules: MoneyRules;
  terms: StoryTerms;
  publications: Publication[];
}) {
  const [state, formAction, pending] = useActionState(requestStory, {});
  // Kept for as long as the page is open, so sending twice is still one story.
  const [id] = useState(storyId);
  const [values, setValues] = useState(start);
  const set = (change: Partial<Values>) => setValues((current) => ({ ...current, ...change }));

  const publication = publications.find((item) => item.id === values.publicationId);
  const quote = publication && quoteStory(publication.price_fils, terms.discount_bps);
  const shortfall = quote ? quote.chargeFils - wallet.ready_fils : 0;
  const errors = state.fieldErrors ?? {};

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
      noValidate
      className="grid gap-10 lg:grid-cols-2 lg:items-start lg:gap-16"
    >
      <input type="hidden" name="story_id" value={id} />
      <input type="hidden" name="replaces_story_id" value={replacesStoryId ?? ""} />
      <input type="hidden" name="expected_charge" value={quote?.chargeFils ?? ""} />

      <div className="flex min-w-0 flex-col gap-6">
        <Field name="publication_id" label="Publication" error={errors.publication_id}>
          {(props) => (
            <select
              {...props}
              value={values.publicationId}
              onChange={(event) => set({ publicationId: event.target.value })}
            >
              <option value="">Choose one</option>
              {Object.entries(TIERS).map(([tier, label]) => (
                <optgroup key={tier} label={label}>
                  {publications
                    .filter((item) => item.tier === tier)
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}, {formatAed(item.price_fils)}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          )}
        </Field>
        <Field name="title" label="Story title" error={errors.title}>
          {(props) => (
            <input
              {...props}
              maxLength={100}
              value={values.title}
              onChange={(event) => set({ title: event.target.value })}
            />
          )}
        </Field>
        <Field
          name="description"
          label="Short description"
          hint="What is the news, and why does it matter?"
          error={errors.description}
        >
          {(props) => (
            <textarea
              {...props}
              rows={5}
              maxLength={1000}
              className={`${props.className} py-3`}
              value={values.description}
              onChange={(event) => set({ description: event.target.value })}
            />
          )}
        </Field>
        <Field
          name="files_url"
          label="Link to files (optional)"
          hint="For example a Google Drive or Dropbox link we can open."
          error={errors.files_url}
        >
          {(props) => (
            <input
              {...props}
              type="url"
              inputMode="url"
              maxLength={500}
              value={values.filesUrl}
              onChange={(event) => set({ filesUrl: event.target.value })}
            />
          )}
        </Field>
        <Field
          name="included_item"
          label="Use something included (optional)"
          hint={`Left from your top-ups: press releases ${terms.press_releases_left}, bios ${terms.bios_left}.`}
        >
          {(props) => (
            <select
              {...props}
              value={values.includedItem}
              onChange={(event) => set({ includedItem: event.target.value })}
            >
              <option value="">No, thanks</option>
              <option value="press_release" disabled={terms.press_releases_left < 1}>
                1 press release
              </option>
              <option value="bio" disabled={terms.bios_left < 1}>
                1 bio
              </option>
            </select>
          )}
        </Field>
      </div>

      <section aria-label="Summary" className="border border-line bg-white p-6 sm:p-8">
        <h2 className="text-2xl">Before you confirm</h2>
        {publication && quote ? (
          <>
            <dl className="mt-6">
              <AmountRow label={`Price, ${publication.name}`} value={formatAed(quote.priceFils)} />
              <AmountRow
                label="Discount"
                value={quote.discountFils ? `- ${formatAed(quote.discountFils)}` : "None"}
              />
              <AmountRow strong label="To put on hold" value={formatAed(quote.chargeFils)} />
              <AmountRow
                label="Ready to spend now"
                value={formatAed(wallet.ready_fils)}
              />
              {shortfall <= 0 && (
                <AmountRow label="Ready to spend after" value={formatAed(-shortfall)} />
              )}
            </dl>
            {quote.discountFils > 0 && (
              <p className="mt-4 text-sm text-muted">{discountWhy(terms.discount_bps, rules)}.</p>
            )}
            <p className="mt-6 font-semibold">No credit is taken until your story is live.</p>
            <p className="mt-2 text-sm text-muted">
              Usually takes about {publication.turnaround_days} days. Sample prices. Editors always
              decide what they publish.
            </p>
          </>
        ) : (
          <p className="mt-6 text-muted">Choose a publication to see the price.</p>
        )}
        <div className="mt-8 flex flex-col gap-4">
          {shortfall > 0 && (
            <Notice tone="warning">
              You need {formatAed(shortfall)} more. Save this as a draft, top up, then finish it.
            </Notice>
          )}
          {state.error && <Notice tone="error">{state.error}</Notice>}
          {state.fieldErrors && <Notice tone="error">Please check the marked fields.</Notice>}
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? "Sending..." : shortfall > 0 ? "Save draft" : "Confirm request"}
          </Button>
        </div>
      </section>
    </form>
  );
}

function Field({
  name,
  label,
  hint,
  error,
  children,
}: {
  name: string;
  label: string;
  hint?: string;
  error?: string;
  children: (props: {
    id: string;
    name: string;
    className: string;
    "aria-invalid"?: true;
    "aria-describedby"?: string;
  }) => ReactNode;
}) {
  const describedBy = [error && `${name}-error`, hint && `${name}-hint`].filter(Boolean).join(" ");
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={name} className="font-semibold">
        {label}
      </label>
      {children({
        id: name,
        name,
        className: error ? INPUT.replace("border-ink/50", "border-danger") : INPUT,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy || undefined,
      })}
      {hint && (
        <p id={`${name}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${name}-error`} className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
