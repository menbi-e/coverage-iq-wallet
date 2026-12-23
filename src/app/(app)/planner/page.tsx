import Form from "next/form";
import { Button, ButtonLink } from "@/components/button";
import { INPUT } from "@/components/input-style";
import { Sila } from "@/components/sila";
import { EN, westernDigits } from "@/lib/i18n";
import { getT, pageTitle } from "@/lib/i18n/server";
import { requireClient } from "@/lib/auth";
import { parseAed } from "@/lib/money";
import { GOALS, isGoal, planRules, suggestMixes } from "@/lib/planner";
import { getStoryOptions } from "@/lib/story-options";
import { Planner } from "./planner";

export const generateMetadata = pageTitle("Campaign planner");



export default async function PlannerPage({ searchParams }: PageProps<"/planner">) {
  const t = await getT();
  const { supabase, profile } = await requireClient();
  const [{ wallet, publications }, discounts, params] = await Promise.all([
    getStoryOptions(supabase, profile.company.id),
    supabase.rpc("my_next_discounts"),
    searchParams,
  ]);
  if (discounts.error) throw new Error(`Could not load discounts: ${discounts.error.message}`);

  const sectors = [...new Set(publications.flatMap((publication) => publication.sectors))].sort();
  const goal = isGoal(params.goal) ? params.goal : null;
  const sector = typeof params.sector === "string" && sectors.includes(params.sector) ? params.sector : "";
  const typed = typeof params.budget === "string" ? westernDigits(params.budget.slice(0, 20)) : null;
  const budget = typed === null ? null : parseAed(typed);
  const problem =
    typed === null
      ? null
      : !budget
        ? t("Please enter your budget in AED, like 10,000.")
        : budget > wallet.ready_fils
          ? t("Your budget can be up to {amount}, what you have ready to spend.", { amount: t.aed(wallet.ready_fils) })
          : null;

  const wanted = goal && budget ? { goal, sector, budgetFils: budget } : null;
  // Stays open when the credit gets less while someone is writing, so no text is lost.
  const plan = wanted && !problem ? suggestMixes(publications, wanted, discounts.data) : { mixes: [], ignoredSector: false };

  return (
    <div className="flex flex-col gap-10">
      <div>
        <h1 className="text-4xl sm:text-5xl">{t("Campaign planner")}</h1>
        <p className="mt-4 max-w-2xl text-muted">
          {t("Tell us your goal and budget. You get up to 3 mixes of publications, and request all stories at once.")}
        </p>
      </div>
      <Sila page="planner" />

      {wallet.ready_fils <= 0 ? (
        <section className="border border-line p-6 sm:p-10">
          <h2 className="text-2xl">{t("Top up first")}</h2>
          <p className="mt-4 max-w-xl text-muted">
            {t("A plan uses the credit you have ready to spend. You have none at the moment.")}
          </p>
          <ButtonLink href="/topup" className="mt-8 w-full sm:w-auto">
            {t("Top up")}
          </ButtonLink>
        </section>
      ) : (
        <Form key={JSON.stringify([goal, sector, typed])} action="/planner" className="grid gap-4 md:grid-cols-3">
          <label className="flex min-w-0 flex-col gap-2 font-semibold">
            {t("Goal")}
            <select name="goal" defaultValue={goal ?? "launch"} className={INPUT}>
              {Object.entries(GOALS).map(([key, { label }]) => (
                <option key={key} value={key}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-2 font-semibold">
            {t("Your sector")}
            <select name="sector" defaultValue={sector} className={INPUT}>
              <option value="">{t("Any")}</option>
              {sectors.map((item) => (
                <option key={item} value={item}>
                  {t.seed(item)}
                </option>
              ))}
            </select>
          </label>
          <div className="flex min-w-0 flex-col gap-2">
            <label htmlFor="budget" className="font-semibold">
              {t("Budget (AED)")}
            </label>
            <input
              id="budget"
              name="budget"
              inputMode="decimal"
              autoComplete="off"
              maxLength={20}
              defaultValue={typed ?? EN.aed(wallet.ready_fils).replace(" AED", "")}
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? "budget-error" : "budget-hint"}
              className={problem ? INPUT.replace("border-ink/50", "border-danger") : INPUT}
            />
            {problem ? (
              <p id="budget-error" role="alert" className="text-sm font-semibold text-danger">
                {problem}
              </p>
            ) : (
              <p id="budget-hint" className="text-sm text-muted">
                {t("Up to {amount}, what you have ready to spend.", { amount: t.aed(wallet.ready_fils) })}
              </p>
            )}
          </div>
          <Button type="submit" className="md:col-span-3 md:justify-self-start">
            {t("Show mixes")}
          </Button>
        </Form>
      )}

      {wanted && (
        <>
          <Planner
            // Another goal or budget starts again.
            key={JSON.stringify(wanted)}
            {...wanted}
            {...plan}
            isBudgetOk={!problem}
            readyFils={wallet.ready_fils}
            discounts={discounts.data}
            allPublications={publications}
          />
          <section className="max-w-2xl border-t border-line pt-10">
            <h2 className="text-2xl">{t("How we choose")}</h2>
            <p className="mt-2 text-muted">{t("Fixed rules, the same for every client.")}</p>
            <ol className="mt-4 list-decimal ps-5">
              {planRules(wanted.goal).map((rule) => (
                <li key={rule} className="py-1">
                  {t(rule)}
                </li>
              ))}
            </ol>
          </section>
        </>
      )}
    </div>
  );
}
