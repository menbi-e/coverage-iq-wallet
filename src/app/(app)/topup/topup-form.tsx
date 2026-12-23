"use client";

import { startTransition, useActionState, useState } from "react";
import { AmountRow } from "@/components/amount-row";
import { Button } from "@/components/button";
import { Notice } from "@/components/form";
import {
  FILS_PER_AED,
  formatAed,
  formatPercent,
  includedText,
  parseWholeAed,
  quoteTopup,
  topupAmountProblem,
  type MoneyRules,
} from "@/lib/money";
import { startTopup } from "./actions";

const CARD =
  "flex min-h-20 cursor-pointer flex-col justify-center border border-line bg-white px-5 py-4 has-checked:border-accent has-checked:outline-1 has-checked:outline-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-accent";

export function TopupForm({
  rules,
  readyFils,
  isFirst,
}: {
  rules: MoneyRules;
  readyFils: number;
  isFirst: boolean;
}) {
  const [state, formAction, pending] = useActionState(startTopup, {});
  const packages = rules.package_amounts_fils.filter(
    (fils) => !topupAmountProblem(fils, rules, isFirst),
  );
  const [choice, setChoice] = useState(packages.length ? String(packages[0]) : "custom");
  const [customText, setCustomText] = useState("");

  const isCustom = choice === "custom";
  const amount = isCustom ? parseWholeAed(customText) : Number(choice);
  const problem = topupAmountProblem(amount, rules, isFirst);
  const quote = amount !== null && !problem ? quoteTopup(amount, rules) : null;
  const included = quote && includedText(quote.pressReleases, quote.bios);
  const minimum = isFirst ? rules.first_topup_min_fils : rules.topup_min_fils;

  return (
    <form
      // Not action={formAction}: that resets the form afterwards, which would
      // highlight a different amount from the one chosen.
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
      noValidate
      className="grid gap-10 lg:grid-cols-2 lg:items-start lg:gap-16"
    >
      <fieldset className="min-w-0">
        <legend className="font-heading text-2xl font-semibold tracking-tight">Choose an amount</legend>
        <div className="mt-6 flex flex-col gap-3">
          {packages.map((fils) => {
            const { bonusFils } = quoteTopup(fils, rules);
            return (
              <label key={fils} className={CARD}>
                <input
                  type="radio"
                  name="choice"
                  className="sr-only"
                  checked={choice === String(fils)}
                  onChange={() => setChoice(String(fils))}
                />
                <span className="font-heading text-2xl font-semibold">{formatAed(fils)}</span>
                {bonusFils > 0 && (
                  <span className="text-accent">+ {formatAed(bonusFils)} bonus</span>
                )}
              </label>
            );
          })}
          <label className={CARD}>
            <input
              type="radio"
              name="choice"
              className="sr-only"
              checked={isCustom}
              onChange={() => setChoice("custom")}
            />
            <span className="font-heading text-2xl font-semibold">Another amount</span>
            <span className="text-muted">
              From {formatAed(minimum)} to {formatAed(rules.topup_max_fils)}
            </span>
          </label>
          {isCustom && (
            <div className="mt-2 flex flex-col gap-2">
              <label htmlFor="custom" className="font-semibold">
                Amount in AED
              </label>
              <input
                id="custom"
                inputMode="numeric"
                autoComplete="off"
                maxLength={12}
                value={customText}
                onChange={(event) => setCustomText(event.target.value)}
                aria-invalid={customText && problem ? true : undefined}
                aria-describedby="custom-help"
                className="min-h-12 w-full rounded-none border border-ink/50 bg-white px-4 text-base"
              />
              <p
                id="custom-help"
                aria-live="polite"
                className={customText && problem ? "text-sm font-semibold text-danger" : "text-sm text-muted"}
              >
                {(customText && problem) ||
                  `Bonus: ${formatPercent(rules.bonus_1_bps)} from ${formatAed(rules.bonus_1_from_fils)}, ${formatPercent(rules.bonus_2_bps)} from ${formatAed(rules.bonus_2_from_fils)}.`}
              </p>
            </div>
          )}
        </div>
      </fieldset>

      <section aria-label="Summary" className="border border-line bg-white p-6 sm:p-8">
        <h2 className="text-2xl">Before you pay</h2>
        {quote ? (
          <>
            <dl className="mt-6">
              <AmountRow label="Credit" value={formatAed(quote.creditFils)} />
              <AmountRow label="Bonus" value={quote.bonusFils ? `+ ${formatAed(quote.bonusFils)}` : "None"} />
              <AmountRow label={`VAT (${formatPercent(rules.vat_bps)} of credit)`} value={formatAed(quote.vatFils)} />
              <AmountRow strong label="Total to pay" value={formatAed(quote.totalFils)} />
              <AmountRow
                label="Ready to spend after"
                value={formatAed(readyFils + quote.creditFils + quote.bonusFils)}
              />
            </dl>
            {included && <p className="mt-6">Included: {included}.</p>}
            <p className="mt-2 text-sm text-muted">
              Your credit is valid for {rules.credit_valid_months} months.
            </p>
          </>
        ) : (
          <p className="mt-6 text-muted">Enter an amount to see what you pay and what you get.</p>
        )}
        <input type="hidden" name="amount" value={amount === null ? "" : amount / FILS_PER_AED} />
        <input type="hidden" name="expected_bonus" value={quote?.bonusFils ?? ""} />
        <input type="hidden" name="expected_total" value={quote?.totalFils ?? ""} />
        <div className="mt-8 flex flex-col gap-4">
          {state.error && <Notice tone="error">{state.error}</Notice>}
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? "Opening the payment page..." : quote ? `Pay ${formatAed(quote.totalFils)}` : "Pay"}
          </Button>
          <p className="text-sm text-muted">
            You pay on a secure Stripe page. This is test mode: no real money is taken.
          </p>
        </div>
      </section>
    </form>
  );
}
