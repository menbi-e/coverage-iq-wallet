import Form from "next/form";
import { AmountRow } from "@/components/amount-row";
import { Button } from "@/components/button";
import { INPUT } from "@/components/input-style";
import { TextLink } from "@/components/text-link";
import { Sila } from "@/components/sila";
import { madeText } from "@/lib/i18n/made";
import { getT, pageTitle } from "@/lib/i18n/server";
import { requireClient } from "@/lib/auth";
import { notes } from "@/lib/statement";
import { getStatement } from "@/lib/statement-query";

export const generateMetadata = pageTitle("Monthly statement");

export default async function StatementPage({ searchParams }: PageProps<"/transactions/statement">) {
  const t = await getT();
  const { supabase, profile } = await requireClient();
  const statement = await getStatement(supabase, profile.company.id, (await searchParams).month);
  const { month, months, isRunning, opening, changes, closing, entries } = statement;

  return (
    <div className="flex flex-col gap-10">
      <div>
        <TextLink href="/transactions">{t("All transactions")}</TextLink>
        <h1 className="mt-4 text-4xl sm:text-5xl">{t("Statement, {month}", { month: t.month(month) })}</h1>
        {isRunning && <p className="mt-4 text-muted">{t("This month isn't over yet, so the numbers can still change.")}</p>}
      </div>

      <Sila page="statement" />
      {t.lang === "ar" && <p className="text-muted">{t("The PDF file is in English.")}</p>}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <Form key={month} action="/transactions/statement" className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <label className="flex flex-col gap-2 font-semibold sm:w-64">
            {t("Month")}
            <select name="month" defaultValue={month} className={INPUT}>
              {months.map((item) => (
                <option key={item} value={item}>
                  {t.month(item)}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" variant="outline">
            {t("Show")}
          </Button>
        </Form>
        <a
          href={`/transactions/statement/pdf?month=${month}`}
          download
          className="inline-flex min-h-12 items-center justify-center bg-accent px-6 py-2 font-semibold text-white transition-colors hover:bg-accent-dark"
        >
          {t("Download PDF")}
        </a>
      </div>

      <section className="max-w-2xl">
        <h2 className="text-2xl">{t("Summary")}</h2>
        <dl className="mt-4 border-b border-line">
          <AmountRow strong label={t("Opening balance")} value={t.aed(opening)} />
          {changes.map(([label, fils]) => (
            <AmountRow key={label} label={t(label)} value={t.signedAed(fils)} />
          ))}
          <AmountRow strong label={isRunning ? t("Balance now") : t("Closing balance")} value={t.aed(closing)} />
        </dl>
        {notes(statement, t).map((note) => (
          <p key={note} className="mt-3 text-sm text-muted">
            {note}
          </p>
        ))}
      </section>

      <section>
        <h2 className="text-2xl">{t("Transactions")}</h2>
        {entries.length > 0 ? (
          <ul className="mt-4 border-t border-line">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-start justify-between gap-6 border-b border-line py-4">
                <div className="min-w-0">
                  <p className="font-semibold">{t(entry.label)}</p>
                  {entry.description && <p className="wrap-anywhere">{madeText(entry.description, t)}</p>}
                  {entry.reason && <p className="wrap-anywhere text-muted">{t.rich("Reason: {reason}", { reason: <bdi>{entry.reason}</bdi> })}</p>}
                  <p className="text-sm text-muted">{t.date(entry.date)}</p>
                </div>
                <div className="shrink-0 text-end">
                  <p className="font-heading text-lg font-semibold">{t.signedAed(entry.change, entry.size)}</p>
                  <p className="text-sm text-muted">{t("Total after {amount}", { amount: t.aed(entry.total) })}</p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 border border-line p-6">{t("No transactions in this month.")}</p>
        )}
      </section>
    </div>
  );
}
