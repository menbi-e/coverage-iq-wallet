import type { Metadata } from "next";
import Form from "next/form";
import { AmountRow } from "@/components/amount-row";
import { Button } from "@/components/button";
import { INPUT } from "@/components/input-style";
import { TextLink } from "@/components/text-link";
import { Sila } from "@/components/sila";
import { requireClient } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { formatAed } from "@/lib/money";
import { monthName, notes, signedAed } from "@/lib/statement";
import { getStatement } from "@/lib/statement-query";

export const metadata: Metadata = { title: "Monthly statement" };

export default async function StatementPage({ searchParams }: PageProps<"/transactions/statement">) {
  const { supabase, profile } = await requireClient();
  const statement = await getStatement(supabase, profile.company.id, (await searchParams).month);
  const { month, months, isRunning, opening, changes, closing, entries } = statement;

  return (
    <div className="flex flex-col gap-10">
      <div>
        <TextLink href="/transactions">All transactions</TextLink>
        <h1 className="mt-4 text-4xl sm:text-5xl">Statement, {monthName(month)}</h1>
        {isRunning && <p className="mt-4 text-muted">This month isn&apos;t over yet, so the numbers can still change.</p>}
      </div>

      <Sila page="statement" />
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <Form key={month} action="/transactions/statement" className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <label className="flex flex-col gap-2 font-semibold sm:w-64">
            Month
            <select name="month" defaultValue={month} className={INPUT}>
              {months.map((item) => (
                <option key={item} value={item}>
                  {monthName(item)}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" variant="outline">
            Show
          </Button>
        </Form>
        <a
          href={`/transactions/statement/pdf?month=${month}`}
          download
          className="inline-flex min-h-12 items-center justify-center bg-accent px-6 py-2 font-semibold text-white transition-colors hover:bg-accent-dark"
        >
          Download PDF
        </a>
      </div>

      <section className="max-w-2xl">
        <h2 className="text-2xl">Summary</h2>
        <dl className="mt-4 border-b border-line">
          <AmountRow strong label="Opening balance" value={formatAed(opening)} />
          {changes.map(([label, fils]) => (
            <AmountRow key={label} label={label} value={signedAed(fils)} />
          ))}
          <AmountRow strong label={isRunning ? "Balance now" : "Closing balance"} value={formatAed(closing)} />
        </dl>
        {notes(statement).map((note) => (
          <p key={note} className="mt-3 text-sm text-muted">
            {note}
          </p>
        ))}
      </section>

      <section>
        <h2 className="text-2xl">Transactions</h2>
        {entries.length > 0 ? (
          <ul className="mt-4 border-t border-line">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-start justify-between gap-6 border-b border-line py-4">
                <div className="min-w-0">
                  <p className="font-semibold">{entry.label}</p>
                  {entry.description && <p className="wrap-anywhere">{entry.description}</p>}
                  {entry.reason && <p className="wrap-anywhere text-muted">Reason: {entry.reason}</p>}
                  <p className="text-sm text-muted">{formatDate(entry.date)}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-heading text-lg font-semibold">{entry.amount}</p>
                  <p className="text-sm text-muted">Total after {entry.total}</p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 border border-line p-6">No transactions in this month.</p>
        )}
      </section>
    </div>
  );
}
