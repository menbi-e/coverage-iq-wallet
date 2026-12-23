"use client";

import { startTransition, useActionState, useState } from "react";
import { AmountRow } from "@/components/amount-row";
import { Button } from "@/components/button";
import { Notice } from "@/components/form";
import { useT } from "@/components/language";
import {
  FILS_PER_AED,
  includedText,
  parseWholeAed,
  quoteTopup,
  topupAmountProblem,
  type MoneyRules,
} from "@/lib/money";
import { westernDigits } from "@/lib/i18n";
import { startTopup } from "./actions";

const CARD =
  "flex min-h-20 cursor-pointer flex-col justify-center border border-line bg-white px-5 py-4 has-checked:border-accent has-checked:outline-1 has-checked:outline-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-accent";

export function TopupForm({
  rules,
  readyFils,
  isFirst,
  startFils,
}: {
  rules: MoneyRules;
  readyFils: number;
  isFirst: boolean;
  /** An amount from a link, filled in. The client can still change it. */
  startFils: number | null;
}) {
  const t = useT();
  const [state, formAction, pending] = useActionState(startTopup, {});
  const packages = rules.package_amounts_fils.filter(
    (fils) => !topupAmountProblem(fils, rules, isFirst, t),
  );
  const [choice, setChoice] = useState(() => {
    if (startFils !== null) return packages.includes(startFils) ? String(startFils) : "custom";
    return packages.length ? String(packages[0]) : "custom";
  });
  const [customText, setCustomText] = useState(startFils === null ? "" : String(startFils / FILS_PER_AED));

  const isCustom = choice === "custom";
  const amount = isCustom ? parseWholeAed(customText) : Number(choice);
  const problem = topupAmountProblem(amount, rules, isFirst, t);
  const quote = amount !== null && !problem ? quoteTopup(amount, rules) : null;
  const included = quote && includedText(quote.pressReleases, quote.bios, t);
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
        <legend className="font-heading text-2xl font-semibold tracking-tight">{t("Choose an amount")}</legend>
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
                <span className="font-heading text-2xl font-semibold">{t.aed(fils)}</span>
                {bonusFils > 0 && (
                  <span className="text-accent">{t("{amount} bonus", { amount: t.signedAed(bonusFils) })}</span>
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
            <span className="font-heading text-2xl font-semibold">{t("Another amount")}</span>
            <span className="text-muted">
              {t("From {min} to {max}", { min: t.aed(minimum), max: t.aed(rules.topup_max_fils) })}
            </span>
          </label>
          {isCustom && (
            <div className="mt-2 flex flex-col gap-2">
              <label htmlFor="custom" className="font-semibold">
                {t("Amount in AED")}
              </label>
              <input
                id="custom"
                inputMode="numeric"
                autoComplete="off"
                maxLength={12}
                value={customText}
                onChange={(event) => setCustomText(westernDigits(event.target.value))}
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
                  t("Bonus: {percent1} from {amount1}, {percent2} from {amount2}.", {
                    percent1: t.percent(rules.bonus_1_bps),
                    amount1: t.aed(rules.bonus_1_from_fils),
                    percent2: t.percent(rules.bonus_2_bps),
                    amount2: t.aed(rules.bonus_2_from_fils),
                  })}
              </p>
            </div>
          )}
        </div>
      </fieldset>

      <section aria-label={t("Summary")} className="border border-line bg-white p-6 sm:p-8">
        <h2 className="text-2xl">{t("Before you pay")}</h2>
        {quote ? (
          <>
            <dl className="mt-6">
              <AmountRow label={t("Credit")} value={t.aed(quote.creditFils)} />
              <AmountRow label={t("Bonus")} value={quote.bonusFils ? t.signedAed(quote.bonusFils) : t("None")} />
              <AmountRow label={t("VAT ({percent} of credit)", { percent: t.percent(rules.vat_bps) })} value={t.aed(quote.vatFils)} />
              <AmountRow strong label={t("Total to pay")} value={t.aed(quote.totalFils)} />
              <AmountRow
                label={t("Ready to spend after")}
                value={t.aed(readyFils + quote.creditFils + quote.bonusFils)}
              />
            </dl>
            {included && <p className="mt-6">{t("Included: {items}.", { items: included })}</p>}
            <p className="mt-2 text-sm text-muted">
              {t.n("valid_months", rules.credit_valid_months)}
            </p>
          </>
        ) : (
          <p className="mt-6 text-muted">{t("Enter an amount to see what you pay and what you get.")}</p>
        )}
        <input type="hidden" name="amount" value={amount === null ? "" : amount / FILS_PER_AED} />
        <input type="hidden" name="expected_bonus" value={quote?.bonusFils ?? ""} />
        <input type="hidden" name="expected_total" value={quote?.totalFils ?? ""} />
        <div className="mt-8 flex flex-col gap-4">
          {state.error && <Notice tone="error">{state.error}</Notice>}
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? t("Opening the payment page...") : quote ? t("Pay {amount}", { amount: t.aed(quote.totalFils) }) : t("Pay")}
          </Button>
          <p className="text-sm text-muted">
            {t("You pay on a secure Stripe page. This is test mode: no real money is taken.")}
          </p>
        </div>
      </section>
    </form>
  );
}
