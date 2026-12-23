import { Notice } from "@/components/form";
import { Sila } from "@/components/sila";
import { getT, pageTitle } from "@/lib/i18n/server";
import { requireClient } from "@/lib/auth";
import { parseWholeAed } from "@/lib/money";
import { getPayments } from "@/lib/payments";
import { getWallet } from "@/lib/wallet";
import { TopupForm } from "./topup-form";

export const generateMetadata = pageTitle("Top up");

export default async function TopupPage({ searchParams }: PageProps<"/topup">) {
  const t = await getT();
  const { supabase } = await requireClient();
  const [{ wallet, rules }, { cancelled, amount }] = await Promise.all([getWallet(supabase), searchParams]);

  return (
    <div className="flex flex-col gap-10">
      <div>
        <h1 className="text-4xl sm:text-5xl">{t("Top up")}</h1>
        <p className="mt-4 text-muted">{t("Your credit stays yours until your story is live.")}</p>
      </div>
      <Sila page="topup" />
      {cancelled && (
        <Notice tone="info">{t("You left the payment page. Nothing was charged and no credit was added.")}</Notice>
      )}
      {getPayments() ? (
        <TopupForm
          // Another amount from a link starts again.
          key={String(amount)}
          startFils={typeof amount === "string" ? parseWholeAed(amount) : null}
          rules={rules} readyFils={wallet.ready_fils} isFirst={wallet.is_first_topup} />
      ) : (
        <Notice tone="error">{t("Payments are not switched on yet. Please contact your agency.")}</Notice>
      )}
    </div>
  );
}
