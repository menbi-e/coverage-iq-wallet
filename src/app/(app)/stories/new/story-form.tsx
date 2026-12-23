"use client";

import { startTransition, useActionState, useState, useTransition, type ReactNode } from "react";
import { AmountRow } from "@/components/amount-row";
import { Button } from "@/components/button";
import { Notice, useFocusOnProblem } from "@/components/form";
import { INPUT } from "@/components/input-style";
import { formatAed, formatPercent, type MoneyRules } from "@/lib/money";
import { canUseFreeFeature, type Reward } from "@/lib/rewards";
import {
  betterDiscount,
  discountWhy,
  quoteStory,
  TIERS,
  type PromoCheck,
  type Publication,
  type StoryTerms,
} from "@/lib/stories";
import { applyPromo, requestStory } from "../actions";

type Values = {
  publicationId: string;
  title: string;
  description: string;
  filesUrl: string;
  includedItem: string;
  useFree: boolean;
};

export function StoryForm({
  storyId,
  replacesStoryId,
  start,
  wallet,
  rules,
  terms,
  rewards,
  promo: startPromo,
  publications,
}: {
  storyId: string;
  replacesStoryId: string | null;
  start: Values;
  wallet: { ready_fils: number };
  rules: MoneyRules;
  terms: StoryTerms;
  rewards: Reward[];
  promo: PromoCheck | null;
  publications: Publication[];
}) {
  const [state, formAction, pending] = useActionState(requestStory, {});
  // Kept for as long as the page is open, so sending twice is still one story.
  const [id] = useState(storyId);
  const [values, setValues] = useState(start);
  const set = (change: Partial<Values>) => setValues((current) => ({ ...current, ...change }));

  const publication = publications.find((item) => item.id === values.publicationId);
  const canBeFree = canUseFreeFeature(rewards, publication);
  const isFree = canBeFree && values.useFree;

  const [typedCode, setTypedCode] = useState(startPromo?.code ?? "");
  const [promo, setPromo] = useState(startPromo);
  const [codeError, setCodeError] = useState(startPromo?.problem ?? null);
  const [isChecking, startChecking] = useTransition();
  const applied = promo && !promo.problem ? promo : null;
  const isWaiting = !isFree && typedCode.trim().toUpperCase() !== (applied?.code ?? "");
  const apply = () =>
    startChecking(async () => {
      if (!typedCode.trim()) {
        setPromo(null);
        setCodeError(null);
        return;
      }
      try {
        const result = await applyPromo(typedCode);
        setPromo(result);
        setTypedCode(result.code);
        setCodeError(result.problem);
      } catch {
        setCodeError("We couldn't check this code. Please try again.");
      }
    });

  const discount = betterDiscount(terms.discount_bps, applied?.bps ?? 0);
  const quote = publication && quoteStory(publication.price_fils, discount.bps);
  const charge = quote ? (isFree ? 0 : quote.chargeFils) : 0;
  const shortfall = charge - wallet.ready_fils;
  const errors = state.fieldErrors ?? {};
  const form = useFocusOnProblem(state);

  return (
    <form
      ref={form}
      onSubmit={(event) => {
        event.preventDefault();
        if (isWaiting) {
          setCodeError("Press Apply to use this code, or empty the box.");
          return;
        }
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
      noValidate
      className="grid gap-10 lg:grid-cols-2 lg:items-start lg:gap-16"
    >
      <input type="hidden" name="story_id" value={id} />
      <input type="hidden" name="replaces_story_id" value={replacesStoryId ?? ""} />
      <input type="hidden" name="expected_charge" value={quote ? charge : ""} />
      <input type="hidden" name="promo_code" value={isFree ? "" : (applied?.code ?? "")} />
      <input type="hidden" name="use_free_feature" value={isFree ? "yes" : ""} />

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
        {canBeFree && (
          <label className="flex min-h-12 cursor-pointer items-center gap-4 border border-accent bg-white p-4 font-semibold">
            <input
              type="checkbox"
              checked={values.useFree}
              onChange={(event) => set({ useFree: event.target.checked })}
              className="size-6 shrink-0 accent-accent"
            />
            Use my free {publication?.tier} feature. This story then costs 0 AED.
          </label>
        )}
        {!isFree && (
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-4">
            <Field name="typed_code" label="Promo code (optional)">
              {(props) => (
                <input
                  {...props}
                  className={codeError ? INPUT.replace("border-ink/50", "border-danger") : INPUT}
                  aria-invalid={codeError ? true : undefined}
                  aria-describedby="promo-message"
                  autoComplete="off"
                  autoCapitalize="characters"
                  maxLength={20}
                  value={typedCode}
                  onChange={(event) => {
                    setTypedCode(event.target.value);
                    setCodeError(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    apply();
                  }}
                />
              )}
            </Field>
            <Button type="button" variant="outline" disabled={isChecking} onClick={apply}>
              {isChecking ? "Checking..." : "Apply"}
            </Button>
            <p id="promo-message" role="status" className="col-span-2 mt-2 text-sm font-semibold">
              {codeError ? (
                <span className="text-danger">{codeError}</span>
              ) : (
                applied && !isWaiting && <span className="text-ok">{applied.code}: {formatPercent(applied.bps)} off.</span>
              )}
            </p>
          </div>
        )}
      </div>

      <section aria-label="Summary" className="border border-line bg-white p-6 sm:p-8">
        <h2 className="text-2xl">Before you confirm</h2>
        {publication && quote ? (
          <>
            <dl className="mt-6">
              <AmountRow label={`Price, ${publication.name}`} value={formatAed(quote.priceFils)} />
              {isFree ? (
                <AmountRow label="Free feature" value={`- ${formatAed(quote.priceFils)}`} />
              ) : (
                <AmountRow
                  label="Discount"
                  value={quote.discountFils ? `- ${formatAed(quote.discountFils)}` : "None"}
                />
              )}
              <AmountRow strong label="To put on hold" value={formatAed(charge)} />
              <AmountRow
                label="Ready to spend now"
                value={formatAed(wallet.ready_fils)}
              />
              {shortfall <= 0 && (
                <AmountRow label="Ready to spend after" value={formatAed(-shortfall)} />
              )}
            </dl>
            {!isFree && quote.discountFils > 0 && (
              <p className="mt-4 text-sm text-muted">
                {discount.usesPromo
                  ? `${formatPercent(discount.bps)} off with code ${applied?.code}`
                  : discountWhy(terms.discount_bps, rules)}
                .
              </p>
            )}
            {!isFree && applied && (terms.discount_bps > 0 || !discount.usesPromo) && (
              <p className="mt-2 text-sm text-muted">
                {discount.usesPromo
                  ? "You get the better of your two discounts, not both."
                  : `Your discount for several stories is just as good or better, so ${applied.code} isn't used up.`}
              </p>
            )}
            <p className="mt-6 font-semibold">{isFree ? "This story costs 0 AED, also when it is live." : "No credit is taken until your story is live."}</p>
            <p className="mt-2 text-sm text-muted">
              Usually takes about {publication.turnaround_days} days. Sample prices. Editors always
              decide what they publish.
            </p>
          </>
        ) : (
          <p className="mt-6 text-muted">Choose a publication to see the price.</p>
        )}
        <div className="mt-8 flex flex-col gap-4">
          {quote && shortfall > 0 && (
            <Notice tone="warning">
              You need {formatAed(shortfall)} more. Save this as a draft, top up, then finish it.
            </Notice>
          )}
          {state.error && <Notice tone="error">{state.error}</Notice>}
          {state.fieldErrors && <Notice tone="error">Please check the marked fields.</Notice>}
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? "Sending..." : quote && shortfall > 0 ? "Save draft" : "Confirm request"}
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
