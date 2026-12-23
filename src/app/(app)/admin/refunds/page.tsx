import type { Metadata } from "next";
import Link from "next/link";
import { EmptyBox } from "@/components/empty-box";
import { Pager, readPage } from "@/components/pager";
import { requireAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { formatAed } from "@/lib/money";
import { REFUND_STATUS } from "@/lib/refunds";

export const metadata: Metadata = { title: "Refunds" };

const PAGE_SIZE = 25;

export default async function RefundsPage({ searchParams }: PageProps<"/admin/refunds">) {
  const { supabase } = await requireAdmin();
  const page = readPage((await searchParams).page);
  const query = () =>
    supabase
      .from("refund_requests")
      .select(
        "*, company:companies!inner(name), story:stories!inner(title, publication_name), cash_refunds(status)",
        { count: "exact" },
      );
  const [open, answered] = await Promise.all([
    query().eq("status", "open").order("created_at"),
    query()
      .neq("status", "open")
      .order("handled_at", { ascending: false })
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
  ]);
  if (open.error) throw new Error(`Could not load refunds: ${open.error.message}`);
  // PGRST103: a page after the last one.
  if (answered.error && answered.error.code !== "PGRST103")
    throw new Error(`Could not load refunds: ${answered.error.message}`);

  const list = (requests: NonNullable<typeof open.data>) => (
    <ul className="mt-6 border-t border-line">
      {requests.map((request) => {
        const isWaiting = request.cash_refunds.some(({ status }) => status === "processing");
        return (
          <li key={request.id} className="border-b border-line">
            <Link
              href={`/admin/refunds/${request.id}`}
              className="flex items-start justify-between gap-6 py-5 hover:bg-white"
            >
              <span className="min-w-0">
                <span className="block font-semibold break-words">{request.company.name}</span>
                <span className="block break-words text-muted">
                  {request.story.publication_name}: {request.story.title}
                </span>
                <span className="block text-sm text-muted">{formatDate(request.created_at)}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-heading text-lg font-semibold">{formatAed(request.paid_fils)}</span>
                <span className="block text-sm text-muted">
                  {isWaiting ? "Stripe is working on it" : REFUND_STATUS[request.status]}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="flex flex-col gap-14">
      <div>
        <h1 className="text-4xl sm:text-5xl">Refunds</h1>
        <p className="mt-4 max-w-xl text-muted">
          Clients can ask for their money back when an outlet didn&apos;t publish. Only unused paid credit can
          be paid back, with its VAT.
        </p>
      </div>
      <section>
        <h2 className="text-2xl">Waiting for your answer{open.data.length > 0 && ` (${open.data.length})`}</h2>
        {open.data.length > 0 ? (
          list(open.data)
        ) : (
          <p className="mt-6 border border-line p-6">Nobody is waiting. New requests appear here.</p>
        )}
      </section>
      {(answered.data?.length ?? 0) > 0 ? (
        <section>
          <h2 className="text-2xl">Answered</h2>
          {list(answered.data!)}
        </section>
      ) : (
        page > 1 && <EmptyBox title="Nothing more">You have reached the end of the list.</EmptyBox>
      )}
      <Pager
        path="/admin/refunds"
        page={page}
        hasNext={page * PAGE_SIZE < (answered.count ?? 0)}
        label="Answered refunds"
      />
    </div>
  );
}
