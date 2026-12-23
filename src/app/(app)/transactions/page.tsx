import type { Metadata } from "next";
import Form from "next/form";
import { Button, ButtonLink } from "@/components/button";
import { INPUT } from "@/components/input-style";
import { TransactionList } from "@/components/transaction-list";
import { Sila } from "@/components/sila";
import { requireClient } from "@/lib/auth";
import { filterParams, readFilters, TRANSACTION_TYPES } from "@/lib/transactions";
import { queryTransactions } from "@/lib/transactions-query";

export const metadata: Metadata = { title: "Transactions" };

const PAGE_SIZE = 25;

export default async function TransactionsPage({ searchParams }: PageProps<"/transactions">) {
  const { supabase, profile } = await requireClient();
  const params = await searchParams;
  const filters = readFilters(params);
  const query = filterParams(filters);
  const page = Math.min(Math.max(Math.trunc(Number(params.page)) || 1, 1), 100_000);

  const { data, count, error } = await queryTransactions(supabase, profile.company.id, filters).range(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE - 1,
  );
  // PGRST103: a page after the last one.
  if (error && error.code !== "PGRST103")
    throw new Error(`Could not load transactions: ${error.message}`);
  const transactions = data ?? [];
  const hasNext = page * PAGE_SIZE < (count ?? 0);

  const pageHref = (target: number) => {
    const next = new URLSearchParams(query);
    if (target > 1) next.set("page", String(target));
    return next.size ? `/transactions?${next}` : "/transactions";
  };

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <h1 className="text-4xl sm:text-5xl">Transactions</h1>
        <ButtonLink href="/transactions/statement" variant="outline" className="w-full sm:w-auto">
          Monthly statement
        </ButtonLink>
      </div>

      <Sila page="transactions" />
      <Form
        key={query.toString()}
        action="/transactions"
        className="grid gap-4 sm:grid-cols-3 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end"
      >
        <label className="flex flex-col gap-2 font-semibold">
          Type
          <select name="type" defaultValue={filters.type ?? ""} className={INPUT}>
            <option value="">All types</option>
            {Object.entries(TRANSACTION_TYPES).map(([type, { label }]) => (
              <option key={type} value={type}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-2 font-semibold">
          From
          <input type="date" name="from" defaultValue={filters.from} className={INPUT} />
        </label>
        <label className="flex min-w-0 flex-col gap-2 font-semibold">
          To
          <input type="date" name="to" defaultValue={filters.to} className={INPUT} />
        </label>
        <Button type="submit" className="sm:col-span-3 lg:col-span-1">
          Show
        </Button>
      </Form>

      {transactions.length > 0 ? (
        <TransactionList transactions={transactions} />
      ) : (
        <section className="border border-line p-6 sm:p-10">
          <h2 className="text-2xl">{query.size || page > 1 ? "Nothing to show here" : "No transactions yet"}</h2>
          <p className="mt-4 max-w-xl text-muted">
            {query.size || page > 1
              ? "No transactions match. Try other dates or another type."
              : "Every top-up and every charge will be listed here. Start by adding credit to your wallet."}
          </p>
          {!query.size && page === 1 && (
            <ButtonLink href="/topup" className="mt-8 w-full sm:w-auto">
              Top up
            </ButtonLink>
          )}
        </section>
      )}

      <div className="flex flex-col gap-4 empty:hidden sm:flex-row sm:flex-wrap">
        {page > 1 && (
          <ButtonLink variant="outline" href={pageHref(page - 1)}>
            Previous
          </ButtonLink>
        )}
        {hasNext && (
          <ButtonLink variant="outline" href={pageHref(page + 1)}>
            Next
          </ButtonLink>
        )}
        {query.size > 0 && (
          <ButtonLink variant="outline" href="/transactions">
            Show all
          </ButtonLink>
        )}
        {transactions.length > 0 && (
          <a
            href={`/transactions/export${query.size ? `?${query}` : ""}`}
            download
            className="inline-flex min-h-12 items-center justify-center border border-ink px-6 py-2 font-semibold transition-colors hover:bg-ink hover:text-paper"
          >
            Download for Excel (CSV)
          </a>
        )}
      </div>
    </div>
  );
}
