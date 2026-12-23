import { TextLink } from "@/components/text-link";
import { formatDate } from "@/lib/dates";
import { formatAed } from "@/lib/money";
import { TRANSACTION_TYPES, type Transaction } from "@/lib/transactions";

export function TransactionList({ transactions }: { transactions: Transaction[] }) {
  return (
    <ul className="border-t border-line">
      {transactions.map((item) => {
        const { label, sign } = TRANSACTION_TYPES[item.type];
        const amount = formatAed(item.amount_fils);
        return (
          <li key={item.id} className="flex items-start justify-between gap-6 border-b border-line py-5">
            <div className="min-w-0">
              <p className="font-semibold">{label}</p>
              {item.description && <p className="break-words">{item.description}</p>}
              {item.reason && <p className="break-words text-muted">Reason: {item.reason}</p>}
              <p className="text-sm text-muted">{formatDate(item.created_at)}</p>
              {item.type === "topup" && item.topup_id && (
                <TextLink href={`/receipts/${item.topup_id}`}>Receipt</TextLink>
              )}
            </div>
            <div className="shrink-0 text-right">
              <p className={`font-heading text-lg font-semibold ${sign === 1 ? "text-ok" : ""}`}>
                {sign === 1 ? "+ " : sign === -1 ? "- " : ""}
                {amount}
              </p>
              {item.bonus_fils > 0 && (
                <p className="text-sm text-muted">includes {formatAed(item.bonus_fils)} bonus</p>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
