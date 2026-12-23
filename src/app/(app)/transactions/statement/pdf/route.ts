import type { NextRequest } from "next/server";
import { requireClient } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { isTooMany, TOO_MANY } from "@/lib/limits";
import { statementPdf } from "@/lib/statement-pdf";
import { getStatement } from "@/lib/statement-query";

/** Always the statement of the logged-in client. There is no way to ask for another one. */
export async function GET(request: NextRequest) {
  const { supabase, profile } = await requireClient();
  const t = await getT();
  if (await isTooMany("export", profile.id)) return new Response(t(TOO_MANY), { status: 429 });
  try {
    const statement = await getStatement(supabase, profile.company.id, request.nextUrl.searchParams.get("month"));
    const pdf = await statementPdf(statement, profile.company.name);
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="coverage-iq-statement-${statement.month}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Statement PDF failed", error instanceof Error ? error.message : "");
    return new Response(t("We couldn't make the file. Please go back and try again."), { status: 500 });
  }
}
