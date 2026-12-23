import { TextLink } from "@/components/text-link";
import { madeText } from "@/lib/i18n/made";
import { getT } from "@/lib/i18n/server";
import { TRANSACTION_TYPES, type Transaction } from "@/lib/transactions";

export async function TransactionList({ transactions }: { transactions: Transaction[] }) {
  const t = await getT();
  return (
    <ul className="border-t border-line">
      {transactions.map((item) => {
        const { label, sign } = TRANSACTION_TYPES[item.type];
        
        return (
          <li key={item.id} className="flex items-start justify-between gap-6 border-b border-line py-5">
            <div className="min-w-0">
              <p className="font-semibold">{t(label)}</p>
              {item.description && <p className="break-words">{madeText(item.description, t)}</p>}
              {item.reason && <p className="break-words text-muted">{t.rich("Reason: {reason}", { reason: <bdi>{item.reason}</bdi> })}</p>}
              <p className="text-sm text-muted">{t.date(item.created_at)}</p>
              {item.type === "topup" && item.topup_id && (
                <TextLink href={`/receipts/${item.topup_id}`}>{t("Receipt")}</TextLink>
              )}
            </div>
            <div className="shrink-0 text-end">
              <p className={`font-heading text-lg font-semibold ${sign === 1 ? "text-ok" : ""}`}>
                {t.signedAed(sign * item.amount_fils, item.amount_fils)}
              </p>
              {item.bonus_fils > 0 && (
                <p className="text-sm text-muted">{t("includes {amount} bonus", { amount: t.aed(item.bonus_fils) })}</p>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
