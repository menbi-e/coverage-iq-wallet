import type { Metadata } from "next";
import Form from "next/form";
import { Button, ButtonLink } from "@/components/button";
import { TextLink } from "@/components/text-link";
import { requireAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { formatAed } from "@/lib/money";
import { REWARD_TIERS } from "@/lib/rewards";

export const metadata: Metadata = { title: "Clients" };

const PAGE_SIZE = 25;

function pageHref(search: string, page: number) {
  const params = new URLSearchParams();
  if (search) params.set("q", search);
  if (page > 1) params.set("page", String(page));
  return params.size ? `/admin/clients?${params}` : "/admin/clients";
}

export default async function ClientsPage({ searchParams }: PageProps<"/admin/clients">) {
  const { supabase } = await requireAdmin();
  const params = await searchParams;
  const search = typeof params.q === "string" ? params.q.trim().slice(0, 200) : "";
  const page = Math.min(Math.max(Math.trunc(Number(params.page)) || 1, 1), 100_000);

  const { data: clients, error } = await supabase.rpc("search_clients", {
    search,
    page_size: PAGE_SIZE,
    page_number: page,
  });
  if (error) throw new Error(`Could not load clients: ${error.message}`);

  const total = clients[0]?.total_count ?? 0;
  const hasNext = page * PAGE_SIZE < total;

  return (
    <div className="flex flex-col gap-10">
      <h1 className="text-4xl sm:text-5xl">Clients</h1>
      <Form action="/admin/clients" role="search" className="flex max-w-2xl flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex flex-1 flex-col gap-2">
          <label htmlFor="q" className="font-semibold">
            Search by company, name or email
          </label>
          <input
            key={search}
            id="q"
            name="q"
            type="search"
            defaultValue={search}
            maxLength={200}
            className="min-h-12 w-full rounded-none border border-ink/50 bg-white px-4 text-base"
          />
        </div>
        <Button type="submit">Search</Button>
      </Form>

      {clients.length > 0 ? (
        <section className="flex flex-col gap-4">
          <p className="text-muted">
            {total === 1 ? "1 client" : `${total} clients`}
            {search && ` matching "${search}"`}
          </p>
          <ul className="border-t border-line">
            {clients.map((client) => (
              <li
                key={client.id}
                className="grid gap-x-6 gap-y-1 border-b border-line py-5 md:grid-cols-[2fr_3fr_2fr] md:items-baseline"
              >
                <h2 className="min-w-0 text-lg break-words">
                  <TextLink href={`/admin/clients/${client.company_id}`}>{client.company_name}</TextLink>
                </h2>
                <p className="min-w-0 break-words">
                  {client.full_name}
                  <span className="block text-muted">{client.email}</span>
                  <span className="block text-sm text-muted">
                    Joined {formatDate(client.created_at)},{" "}
                    {client.tier ? `${REWARD_TIERS[client.tier]} tier` : "no tier yet"}
                  </span>
                </p>
                <div className="mt-2 md:mt-0 md:text-right">
                  <p className="font-heading text-lg font-semibold">
                    {formatAed(client.ready_fils)}
                    <span className="font-sans text-sm font-normal text-muted"> ready to spend</span>
                  </p>
                  {client.held_fils > 0 && (
                    <p className="text-sm text-muted">{formatAed(client.held_fils)} on hold</p>
                  )}
                  {client.is_low && (
                    <p className="mt-2 inline-block border border-accent px-2 py-1 text-sm font-semibold text-accent">
                      Low balance
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section className="border border-line p-6 sm:p-10">
          <h2 className="text-2xl">
            {search ? "No clients found" : page > 1 ? "No more clients" : "No clients yet"}
          </h2>
          <p className="mt-4 max-w-xl break-words text-muted">
            {search
              ? `Nothing matches "${search}". Check the spelling or try a shorter word.`
              : page > 1
                ? "You have reached the end of the list."
                : "When a client signs up, they appear here automatically."}
          </p>
        </section>
      )}

      {(search || page > 1 || hasNext) && (
        <nav aria-label="Client list" className="flex flex-wrap gap-4">
          {page > 1 && (
            <ButtonLink variant="outline" href={pageHref(search, page - 1)}>
              Previous
            </ButtonLink>
          )}
          {hasNext && (
            <ButtonLink variant="outline" href={pageHref(search, page + 1)}>
              Next
            </ButtonLink>
          )}
          {search && (
            <ButtonLink variant="outline" href="/admin/clients">
              Show all clients
            </ButtonLink>
          )}
        </nav>
      )}
    </div>
  );
}
