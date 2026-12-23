import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { ButtonLink } from "@/components/button";
import { requireAdmin } from "@/lib/auth";
import { PlacementForm } from "./placement-form";

export const metadata: Metadata = { title: "Log a placement" };

export default async function LogPlacementPage({ searchParams }: PageProps<"/admin/stories/new">) {
  const { supabase } = await requireAdmin();
  const [{ client }, clients, publications] = await Promise.all([
    searchParams,
    supabase.from("profiles").select("company:companies!inner(id, name)").eq("role", "client"),
    supabase.from("publications").select("*").eq("is_active", true).order("name"),
  ]);
  if (clients.error) throw new Error(`Could not load clients: ${clients.error.message}`);
  if (publications.error) throw new Error(`Could not load publications: ${publications.error.message}`);
  const companies = clients.data.map(({ company }) => company).sort((a, b) => a.name.localeCompare(b.name));
  const isReady = companies.length > 0 && publications.data.length > 0;

  return (
    <div className="flex flex-col gap-10">
      <div>
        <h1 className="text-4xl sm:text-5xl">Log a placement</h1>
        <p className="mt-4 max-w-xl text-muted">
          For a story you arranged for a client yourself. It uses their credit, with the same rules as
          their own requests.
        </p>
      </div>
      {isReady ? (
        <PlacementForm
          storyId={randomUUID()}
          companies={companies}
          companyId={companies.some(({ id }) => id === client) ? String(client) : ""}
          publications={publications.data}
        />
      ) : (
        <section className="border border-line p-6 sm:p-10">
          <h2 className="text-2xl">Not possible yet</h2>
          <p className="mt-4 max-w-xl text-muted">
            {companies.length ? "There are no publications shown to clients." : "No client has signed up yet."}
          </p>
          {companies.length > 0 && (
            <ButtonLink href="/admin/publications" className="mt-8 w-full sm:w-auto">
              See publications
            </ButtonLink>
          )}
        </section>
      )}
    </div>
  );
}
