import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/button";
import { EmptyBox } from "@/components/empty-box";
import { Notice } from "@/components/form";
import { requireAdmin } from "@/lib/auth";
import { formatAed } from "@/lib/money";
import { TIERS } from "@/lib/stories";

export const metadata: Metadata = { title: "Publications" };

export default async function AdminPublicationsPage({ searchParams }: PageProps<"/admin/publications">) {
  const { supabase } = await requireAdmin();
  const [{ saved }, { data, error }] = await Promise.all([
    searchParams,
    supabase.from("publications").select("*").order("is_active", { ascending: false }).order("name"),
  ]);
  if (error) throw new Error(`Could not load publications: ${error.message}`);

  return (
    <div className="flex flex-col gap-10">
      {saved && <Notice tone="success">Saved.</Notice>}
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="text-4xl sm:text-5xl">Publications</h1>
          <p className="mt-4 max-w-xl text-muted">
            A new price only counts for new requests. Hide a publication to stop new requests. Its stories
            carry on.
          </p>
        </div>
        <ButtonLink href="/admin/publications/new">Add a publication</ButtonLink>
      </div>
      {data.length > 0 ? (
        <ul className="border-t border-line">
          {data.map((item) => (
            <li key={item.id} className="border-b border-line">
              <Link
                href={`/admin/publications/${item.id}`}
                className={`flex items-start justify-between gap-6 py-5 hover:bg-white ${item.is_active ? "" : "text-muted"}`}
              >
                <span className="min-w-0">
                  <span className="block font-semibold break-words underline underline-offset-4">{item.name}</span>
                  <span className="block text-sm text-muted">
                    {TIERS[item.tier]}, about {item.turnaround_days} days
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-heading text-lg font-semibold">{formatAed(item.price_fils)}</span>
                  {!item.is_active && <span className="block text-sm font-semibold">Hidden</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyBox title="No publications yet">Add the first one, so clients can request stories.</EmptyBox>
      )}
    </div>
  );
}
