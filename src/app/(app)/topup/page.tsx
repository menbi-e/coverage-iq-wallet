import type { Metadata } from "next";
import { Notice } from "@/components/form";
import { Sila } from "@/components/sila";
import { requireClient } from "@/lib/auth";
import { getPayments } from "@/lib/payments";
import { getWallet } from "@/lib/wallet";
import { TopupForm } from "./topup-form";

export const metadata: Metadata = { title: "Top up" };

export default async function TopupPage({ searchParams }: PageProps<"/topup">) {
  const { supabase } = await requireClient();
  const [{ wallet, rules }, { cancelled }] = await Promise.all([getWallet(supabase), searchParams]);

  return (
    <div className="flex flex-col gap-10">
      <div>
        <h1 className="text-4xl sm:text-5xl">Top up</h1>
        <p className="mt-4 text-muted">Your credit stays yours until your story is live.</p>
      </div>
      <Sila page="topup" />
      {cancelled && (
        <Notice tone="info">You left the payment page. Nothing was charged and no credit was added.</Notice>
      )}
      {getPayments() ? (
        <TopupForm rules={rules} readyFils={wallet.ready_fils} isFirst={wallet.is_first_topup} />
      ) : (
        <Notice tone="error">Payments are not switched on yet. Please contact your agency.</Notice>
      )}
    </div>
  );
}
