"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { AmountRow } from "@/components/amount-row";
import { Button } from "@/components/button";
import { Notice } from "@/components/form";
import { INPUT } from "@/components/input-style";
import { useT } from "@/components/language";
import {
  checkPlanTexts,
  planMoneyProblem,
  planReason,
  pricePlan,
  type GoalKey,
  type Mix,
  type PlanStory,
} from "@/lib/planner";
import { TIERS, type Publication } from "@/lib/stories";
import type { Phrase } from "@/lib/i18n";
import { requestPlan } from "./actions";

type Step = "choose" | "write" | "review";

/** Choose a mix, write the stories, check, send. Only the last step talks to the server. */
export function Planner({
  goal,
  sector,
  budgetFils: wantedBudget,
  isBudgetOk,
  mixes,
  ignoredSector,
  readyFils,
  discounts,
  allPublications,
}: {
  goal: GoalKey;
  sector: string;
  budgetFils: number;
  isBudgetOk: boolean;
  mixes: Mix[];
  ignoredSector: boolean;
  readyFils: number;
  discounts: number[];
  allPublications: Publication[];
}) {
  const t = useT();
  const budgetFils = Math.min(wantedBudget, readyFils);
  const [step, setStep] = useState<Step>("choose");
  const [stories, setStories] = useState<PlanStory[]>([]);
  const [errors, setErrors] = useState<Record<string, Phrase>>({});
  const [state, send, pending] = useActionState(requestPlan, {});
  // The first problem box, or the new heading after a step.
  const area = useRef<HTMLElement>(null);
  const [moved, setMoved] = useState(0);
  useEffect(() => {
    if (!moved) return;
    const target = area.current?.querySelector<HTMLElement>("[aria-invalid=true]") ?? area.current?.querySelector("h2");
    target?.focus();
    target?.scrollIntoView({ block: "center" });
  }, [moved]);
  const go = (next: Step) => {
    setStep(next);
    setMoved((count) => count + 1);
  };

  const problemOf = (field: string) => errors[field] && t(errors[field]);
  const find = (id: string) => allPublications.find((publication) => publication.id === id);
  const chosen = stories.flatMap((story) => find(story.publicationId) ?? []);
  const isMissing = chosen.length < stories.length;
  const total = pricePlan(chosen, discounts);
  const quoteOf = (publicationId: string) => total.lines.find(({ publication }) => publication.id === publicationId);
  const moneyProblem = isMissing
    ? t("One publication isn't available any more. Please swap or remove it.")
    : planMoneyProblem(total.chargeFils, budgetFils, readyFils, t);

  const change = (id: string, values: Partial<PlanStory>) =>
    setStories((old) => old.map((story) => (story.id === id ? { ...story, ...values } : story)));

  const amounts = (
    <dl>
      <AmountRow label={t("Prices together")} value={t.aed(total.priceFils)} />
      <AmountRow
        label={t("Discount")}
        value={total.discountFils ? t.signedAed(-total.discountFils) : t("None")}
      />
      <AmountRow strong label={t("Total to put on hold")} value={t.aed(total.chargeFils)} />
      <AmountRow label={t("Your budget")} value={t.aed(budgetFils)} />
      {!moneyProblem && <AmountRow label={t("Ready to spend after")} value={t.aed(readyFils - total.chargeFils)} />}
    </dl>
  );

  // The page already says what is wrong with the budget.
  if (step === "choose" && !isBudgetOk) return null;

  if (step === "choose" && mixes.length === 0)
    return (
      <section className="border border-line p-6 sm:p-10">
        <h2 className="text-2xl">{t("No mix fits")}</h2>
        <p className="mt-4 max-w-xl text-muted">
          {t(
            "No publication for this goal and sector costs {amount} or less. Try a higher budget, another goal, or any sector.",
            { amount: t.aed(budgetFils) },
          )}
        </p>
      </section>
    );

  if (step === "choose")
    return (
      <section ref={area}>
        <h2 tabIndex={-1} className="text-2xl">
          {t.n("mixes", mixes.length)}
        </h2>
        <p className="mt-2 text-sm text-muted">{t("Sample prices. Editors always decide what they publish.")}</p>
        {ignoredSector && (
          <div className="mt-4">
            <Notice tone="info">
              {t("No publication for this goal covers {sector}, so the sector is left out here.", {
                sector: t.seed(sector),
              })}
            </Notice>
          </div>
        )}
        <ul className="mt-6 grid gap-px border border-line bg-line lg:grid-cols-3">
          {mixes.map((mix) => {
            const price = pricePlan(mix.publications, discounts);
            return (
              <li key={mix.name} className="flex min-w-0 flex-col gap-6 bg-paper p-6 sm:p-8">
                <div>
                  <h3 className="text-xl">{t(mix.name)}</h3>
                  <p className="mt-1 text-sm text-muted">{t(mix.text, { max: mix.max })}</p>
                </div>
                <ul className="border-t border-line">
                  {price.lines.map((line) => (
                    <li key={line.publication.id} className="border-b border-line py-3">
                      <p className="flex justify-between gap-4 font-semibold">
                        <span className="min-w-0 break-words">{line.publication.name}</span>
                        <span className="shrink-0">{t.aed(line.chargeFils)}</span>
                      </p>
                      <p className="text-sm text-muted">{planReason(line.publication, goal, sector, t)}</p>
                    </li>
                  ))}
                </ul>
                <dl className="mt-auto">
                  {price.discountFils > 0 && (
                    <AmountRow label={t("Discount, already taken off")} value={t.aed(price.discountFils)} />
                  )}
                  <AmountRow strong label={t("Total")} value={t.aed(price.chargeFils)} />
                  <AmountRow label={t("Ready to spend after")} value={t.aed(readyFils - price.chargeFils)} />
                </dl>
                <Button
                  type="button"
                  aria-label={t("Use this mix: {name}", { name: t(mix.name) })}
                  onClick={() => {
                    setStories(
                      price.lines.map(({ publication }) => ({
                        id: crypto.randomUUID(),
                        publicationId: publication.id,
                        title: "",
                        description: "",
                      })),
                    );
                    setErrors({});
                    go("write");
                  }}
                >
                  {t("Use this mix")}
                </Button>
              </li>
            );
          })}
        </ul>
      </section>
    );

  if (step === "write")
    return (
      <section ref={area} className="grid gap-10 lg:grid-cols-[3fr_2fr] lg:items-start lg:gap-16">
        <form
          id="plan-stories"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const found = checkPlanTexts(stories);
            setErrors(found);
            if (Object.keys(found).length) setMoved((count) => count + 1);
            else if (!moneyProblem) go("review");
          }}
          className="flex min-w-0 flex-col gap-8"
        >
          <h2 tabIndex={-1} className="text-2xl">
            {t("Write your stories")}
          </h2>
          {stories.length === 0 && (
            <p className="border border-line p-6">{t("You removed every story. Choose another mix to go on.")}</p>
          )}
          {stories.map((story, index) => {
            const publication = find(story.publicationId);
            const quote = quoteOf(story.publicationId);
            return (
              <fieldset key={story.id} className="min-w-0 border border-line bg-white p-5 sm:p-6">
                <legend className="float-left w-full">
                  <span className="flex flex-wrap justify-between gap-x-4 font-heading text-xl font-semibold">
                    <span className="min-w-0 break-words">
                      {index + 1}. <bdi>{publication?.name ?? t("Not available any more")}</bdi>
                    </span>
                    {quote && <span>{t.aed(quote.chargeFils)}</span>}
                  </span>
                </legend>
                <div className="clear-both flex flex-col gap-5">
                  {publication && (
                    <p className="pt-1 text-sm text-muted">{planReason(publication, goal, sector, t)}</p>
                  )}
                  <label className="flex min-w-0 flex-col gap-2 font-semibold">
                    {t("Publication (choose another one to swap)")}
                    <select
                      value={publication ? story.publicationId : ""}
                      onChange={(event) => change(story.id, { publicationId: event.target.value })}
                      className={INPUT}
                    >
                      {!publication && <option value="">{t("Choose one")}</option>}
                      {allPublications
                        .filter(({ id }) => id === story.publicationId || !stories.some((other) => other.publicationId === id))
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {t.list([item.name, t(TIERS[item.tier]), t.aed(item.price_fils)])}
                          </option>
                        ))}
                    </select>
                  </label>
                  <TextBox
                    id={`title-${story.id}`}
                    label={t("Story title")}
                    max={100}
                    value={story.title}
                    error={problemOf(`title-${story.id}`)}
                    onChange={(title) => change(story.id, { title })}
                  />
                  <TextBox
                    id={`description-${story.id}`}
                    label={t("Short description")}
                    max={1000}
                    rows={4}
                    value={story.description}
                    error={problemOf(`description-${story.id}`)}
                    onChange={(description) => change(story.id, { description })}
                  />
                  <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                    {index > 0 && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          change(story.id, { title: stories[0].title, description: stories[0].description })
                        }
                      >
                        {t("Copy text from story 1")}
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      aria-label={publication ? t("Remove {outlet}", { outlet: publication.name }) : t("Remove this story")}
                      onClick={() => {
                        setStories((old) => old.filter(({ id }) => id !== story.id));
                        setMoved((count) => count + 1);
                      }}
                    >
                      {t("Remove")}
                    </Button>
                  </div>
                </div>
              </fieldset>
            );
          })}
        </form>
        <div className="border border-line bg-white p-6 sm:p-8 lg:sticky lg:top-6">
          <h3 className="mb-6 text-2xl">{t("Your plan")}</h3>
          {amounts}
          <div className="mt-6 flex flex-col gap-4">
            {moneyProblem && stories.length > 0 && <Notice tone="warning">{moneyProblem}</Notice>}
            {Object.keys(errors).length > 0 && <Notice tone="error">{t("Please check the marked fields.")}</Notice>}
            {stories.length > 0 && (
              <Button type="submit" form="plan-stories" disabled={Boolean(moneyProblem)} className="w-full">
                {t("Review the plan")}
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => go("choose")} className="w-full">
              {t("Choose another mix")}
            </Button>
          </div>
        </div>
      </section>
    );

  return (
    <section ref={area} className="max-w-2xl border border-ink bg-white p-6 sm:p-8">
      <h2 tabIndex={-1} className="text-2xl">
        {t("Check your plan")}
      </h2>
      <ol className="mt-6 border-t border-line">
        {total.lines.map(({ publication, chargeFils }) => {
          const story = stories.find(({ publicationId }) => publicationId === publication.id)!;
          return (
            <li key={story.id} className="border-b border-line py-4">
              <p className="flex justify-between gap-4 font-semibold">
                <span className="min-w-0 break-words">{publication.name}</span>
                <span className="shrink-0">{t.aed(chargeFils)}</span>
              </p>
              <p className="mt-1 wrap-anywhere"><bdi>{story.title}</bdi></p>
              <p className="text-sm wrap-anywhere whitespace-pre-line text-muted"><bdi>{story.description}</bdi></p>
            </li>
          );
        })}
      </ol>
      <div className="mt-6">{amounts}</div>
      <p className="mt-6 font-semibold">{t("No credit is taken until a story is live.")}</p>
      <p className="mt-1 text-sm text-muted">{t("All stories are requested together. If one can't be, none is.")}</p>
      <div className="mt-6 flex flex-col gap-4">
        {moneyProblem && <Notice tone="warning">{moneyProblem}</Notice>}
        {state.error && <Notice tone="error">{state.error}</Notice>}
        {state.fieldErrors && <Notice tone="error">{t("Please go back and check the texts.")}</Notice>}
        <Button
          type="button"
          disabled={pending || Boolean(moneyProblem)}
          className="w-full"
          onClick={() =>
            startTransition(() =>
              send({
                budgetFils,
                // In the order of the prices, because the discount depends on it.
                stories: total.lines.map(({ publication, chargeFils }) => ({
                  ...stories.find(({ publicationId }) => publicationId === publication.id)!,
                  chargeFils,
                })),
              }),
            )
          }
        >
          {pending
            ? t("Sending...")
            : t.n("request_all", stories.length)}
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => go("write")} className="w-full">
          {t("Go back and change")}
        </Button>
      </div>
    </section>
  );
}

function TextBox({
  id,
  label,
  max,
  rows,
  value,
  error,
  onChange,
}: {
  id: string;
  label: string;
  max: number;
  rows?: number;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const props = {
    id,
    value,
    maxLength: max,
    "aria-invalid": error ? (true as const) : undefined,
    "aria-describedby": error ? `${id}-error` : undefined,
    className: `${error ? INPUT.replace("border-ink/50", "border-danger") : INPUT}${rows ? " py-3" : ""}`,
    onChange: (event: { target: { value: string } }) => onChange(event.target.value),
  };
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      {rows ? <textarea rows={rows} {...props} /> : <input {...props} />}
      {error && (
        <p id={`${id}-error`} className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
