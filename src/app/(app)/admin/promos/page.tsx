import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/button";
import { EmptyBox } from "@/components/empty-box";
import { Notice } from "@/components/form";
import { requireAdmin } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { formatAed, formatPercent } from "@/lib/money";
import { promoStatus } from "@/lib/promos";

export const metadata: Metadata = { title: "Promo codes" };

export default async function PromosPage({ searchParams }: PageProps<"/admin/promos">) {
  const { supabase } = await requireAdmin();
  const [{ saved }, promos, uses] = await Promise.all([
    searchParams,
    supabase.from("promo_codes").select("*").order("created_at", { ascending: false }),
    supabase.rpc("promo_uses"),
  ]);
  if (promos.error) throw new Error(`Could not load promo codes: ${promos.error.message}`);
  if (uses.error) throw new Error(`Could not load promo codes: ${uses.error.message}`);

  return (
    <div className="flex flex-col gap-10">
      {saved && <Notice tone="success">Saved.</Notice>}
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="text-4xl sm:text-5xl">Promo codes</h1>
          <p className="mt-4 max-w-xl text-muted">
            A code gives a percent off one story. Clients get the better of a code or the discount for
            several stories, never both.
          </p>
        </div>
        <ButtonLink href="/admin/promos/new">Add a promo code</ButtonLink>
      </div>
      {promos.data.length > 0 ? (
        <ul className="border-t border-line">
          {promos.data.map((promo) => {
            const used = uses.data.find(({ promo_id: id }) => id === promo.id);
            return (
              <li key={promo.id} className="border-b border-line">
                <Link
                  href={`/admin/promos/${promo.id}`}
                  className="grid gap-x-6 gap-y-2 py-5 hover:bg-white sm:grid-cols-2"
                >
                  <span className="min-w-0">
                    <span className="block font-semibold break-words underline underline-offset-4">
                      {promo.code}, {formatPercent(promo.percent_bps)} off
                    </span>
                    <span className="block break-words text-muted">{promo.title}</span>
                    <span className="block text-sm text-muted">
                      {formatDateTime(promo.starts_at)} to {formatDateTime(promo.ends_at)}
                    </span>
                  </span>
                  <span className="sm:text-right">
                    <span className="block font-semibold">{promoStatus(promo, used?.uses ?? 0)}</span>
                    <span className="block text-sm text-muted">
                      Used {used?.uses ?? 0} of {promo.max_uses}
                    </span>
                    <span className="block text-sm text-muted">
                      {formatAed(used?.discounts_fils ?? 0)} in discounts
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyBox title="No promo codes yet">Add the first one, and show it as an offer if you like.</EmptyBox>
      )}
    </div>
  );
}
