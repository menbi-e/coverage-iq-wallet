import type { NextRequest } from "next/server";
import { requireClient } from "@/lib/auth";
import { toCsv } from "@/lib/csv";
import { plainText, type Phrase } from "@/lib/i18n";
import { madeText } from "@/lib/i18n/made";
import { getT } from "@/lib/i18n/server";
import { isTooMany, TOO_MANY } from "@/lib/limits";
import { plainAed } from "@/lib/money";
import { readFilters, TRANSACTION_TYPES } from "@/lib/transactions";
import { queryTransactions } from "@/lib/transactions-query";

const BATCH = 1000;

const HEADINGS: Phrase[] = [
  "Number",
  "Date (Dubai time)",
  "Type",
  "Description",
  "Reason",
  "Amount (AED)",
  "From paid credit (AED)",
  "From bonus (AED)",
  "Change to total (AED)",
  "Ready to spend after (AED)",
  "On hold after (AED)",
];

export async function GET(request: NextRequest) {
  const { supabase, profile } = await requireClient();
  const t = await getT();
  if (await isTooMany("export", profile.id)) return new Response(t(TOO_MANY), { status: 429 });
  const filters = readFilters(Object.fromEntries(request.nextUrl.searchParams));
  const rows = [HEADINGS.map((heading) => t(heading))];

  let lastId = Number.MAX_SAFE_INTEGER;
  while (true) {
    const { data, error } = await queryTransactions(supabase, profile.company.id, filters)
      .lt("id", lastId)
      .limit(BATCH);
    if (error) {
      console.error("CSV export failed", error.message);
      return new Response(t("We couldn't make the file. Please go back and try again."), { status: 500 });
    }
    for (const item of data) {
      const { label, sign } = TRANSACTION_TYPES[item.type];
      rows.push([
        String(item.id),
        t.dateTime(item.created_at),
        t(label),
        plainText(madeText(item.description ?? "", t)),
        item.reason ?? "",
        plainAed(item.amount_fils),
        plainAed(item.paid_fils),
        plainAed(item.bonus_fils),
        plainAed(sign * item.amount_fils),
        plainAed(item.ready_after_fils),
        plainAed(item.held_after_fils),
      ]);
      lastId = item.id;
    }
    if (data.length < BATCH) break;
  }

  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="coverage-iq-transactions.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
