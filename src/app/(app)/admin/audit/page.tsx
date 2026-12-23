import type { Metadata } from "next";
import Form from "next/form";
import { Button } from "@/components/button";
import { EmptyBox } from "@/components/empty-box";
import { INPUT } from "@/components/input-style";
import { Pager, readPage } from "@/components/pager";
import { TextLink } from "@/components/text-link";
import { AUDIT_ACTIONS, auditChanges, isAuditAction } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";

export const metadata: Metadata = { title: "Audit log" };

const PAGE_SIZE = 25;

export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  const { supabase } = await requireAdmin();
  const params = await searchParams;
  const page = readPage(params.page);
  const action = isAuditAction(params.action) ? params.action : undefined;

  let query = supabase
    .from("audit_log")
    .select("*, company:companies(name)", { count: "exact" })
    .order("id", { ascending: false });
  if (action) query = query.eq("action", action);
  const { data, count, error } = await query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  // PGRST103: a page after the last one.
  if (error && error.code !== "PGRST103") throw new Error(`Could not load the audit log: ${error.message}`);
  const entries = data ?? [];

  return (
    <div className="flex flex-col gap-10">
      <div>
        <h1 className="text-4xl sm:text-5xl">Audit log</h1>
        <p className="mt-4 max-w-xl text-muted">
          Everything the agency changed. Nobody can edit or delete it.
        </p>
      </div>
      <Form key={action} action="/admin/audit" className="flex max-w-xl flex-col gap-4 sm:flex-row sm:items-end">
        <label className="flex flex-1 flex-col gap-2 font-semibold">
          What happened
          <select name="action" defaultValue={action ?? ""} className={INPUT}>
            <option value="">Everything</option>
            {Object.entries(AUDIT_ACTIONS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit">Show</Button>
      </Form>

      {entries.length > 0 ? (
        <ul className="border-t border-line">
          {entries.map((entry) => (
            <li key={entry.id} className="grid gap-x-10 gap-y-4 border-b border-line py-6 lg:grid-cols-2">
              <div className="min-w-0">
                <h2 className="text-lg">{AUDIT_ACTIONS[entry.action]}</h2>
                {entry.subject && <p className="break-words">{entry.subject}</p>}
                {entry.company_id && entry.company && (
                  <TextLink href={`/admin/clients/${entry.company_id}`}>{entry.company.name}</TextLink>
                )}
                {entry.reason && <p className="break-words">Reason: {entry.reason}</p>}
                <p className="mt-1 text-sm break-words text-muted">
                  {entry.actor_name}, {formatDateTime(entry.created_at)}
                </p>
              </div>
              <dl className="flex min-w-0 flex-col gap-1 text-sm">
                {auditChanges(entry.before, entry.after).map(({ label, before, after }) => (
                  <div key={label} className="grid grid-cols-2 gap-4">
                    <dt className="text-muted">{label}</dt>
                    <dd className="min-w-0 break-words">
                      {before !== null && after !== null && before !== after ? (
                        <>
                          {before} <span aria-label="became">→</span> <strong>{after}</strong>
                        </>
                      ) : (
                        (after ?? before)
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyBox title={action || page > 1 ? "Nothing to show here" : "Nothing yet"}>
          {action || page > 1
            ? "Try another choice, or go back to the first page."
            : "When someone at the agency changes something, it is written down here."}
        </EmptyBox>
      )}
      <Pager
        path="/admin/audit"
        query={new URLSearchParams(action && { action })}
        page={page}
        hasNext={page * PAGE_SIZE < (count ?? 0)}
        label="Audit log pages"
      />
    </div>
  );
}
