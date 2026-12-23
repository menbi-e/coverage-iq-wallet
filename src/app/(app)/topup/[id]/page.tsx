import { notFound } from "next/navigation";
import { ButtonLink } from "@/components/button";
import type { Phrase } from "@/lib/i18n";
import { getT, pageTitle } from "@/lib/i18n/server";
import { requireClient } from "@/lib/auth";
import { includedText } from "@/lib/money";
import type { TopupStatus } from "@/lib/supabase/types";
import { isUuid } from "@/lib/uuid";
import { KeepChecking } from "./keep-checking";

export const generateMetadata = pageTitle("Your top-up");

const MESSAGES: Record<Exclude<TopupStatus, "paid">, { title: Phrase; text: Phrase }> = {
  pending: {
    title: "We're checking your payment",
    text: "This usually takes a few seconds. You can leave this page: your credit appears in your wallet as soon as the payment is confirmed.",
  },
  processing: {
    title: "Your payment is on its way",
    text: "Some ways to pay take longer, sometimes a few days. Your credit appears in your wallet as soon as the money arrives. Please don't pay again.",
  },
  failed: {
    title: "The payment didn't work",
    text: "No credit was added. Please try again or use another card.",
  },
  cancelled: {
    title: "This payment wasn't finished",
    text: "Nothing was charged and no credit was added.",
  },
};

/** Only shows what the database says. Opening this page never adds credit. */
export default async function TopupStatusPage({ params }: PageProps<"/topup/[id]">) {
  const t = await getT();
  const { supabase, profile } = await requireClient();
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const { data: topup, error } = await supabase
    .from("topups")
    .select("*")
    .eq("id", id)
    .eq("company_id", profile.company.id)
    .maybeSingle();
  if (error) throw new Error(`Could not load top-up: ${error.message}`);
  if (!topup) notFound();

  if (topup.status === "paid") {
    const included = includedText(topup.press_releases, topup.bios, t);
    const { data: draft } = await supabase
      .from("stories")
      .select("id")
      .eq("company_id", profile.company.id)
      .eq("status", "draft")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return (
      <Message
        title={t("{amount} added", { amount: t.aed(topup.credit_fils + topup.bonus_fils) })}
        text={[t("Your credit is ready to spend."), included && t("This top-up includes {items}.", { items: included })]
          .filter(Boolean)
          .join(" ")}
      >
        {draft && <ButtonLink href={`/stories/new?draft=${draft.id}`}>{t("Finish your draft story")}</ButtonLink>}
        <ButtonLink href="/home" variant={draft ? "outline" : "primary"}>
          {t("Go to my wallet")}
        </ButtonLink>
        <ButtonLink href={`/receipts/${topup.id}`} variant="outline">
          {t("See receipt")}
        </ButtonLink>
      </Message>
    );
  }

  const { title, text } = MESSAGES[topup.status];
  const waiting = topup.status === "pending" || topup.status === "processing";
  return (
    <Message title={t(title)} text={t(text)}>
      {topup.status === "pending" && <KeepChecking />}
      {!waiting && <ButtonLink href="/topup">{t("Try again")}</ButtonLink>}
      <ButtonLink href="/home" variant="outline">
        {t("Go to my wallet")}
      </ButtonLink>
    </Message>
  );
}

function Message({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="flex max-w-xl flex-col gap-6" aria-live="polite">
      <h1 className="text-4xl sm:text-5xl">{title}</h1>
      <p className="text-lg text-muted">{text}</p>
      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:flex-wrap">{children}</div>
    </div>
  );
}
