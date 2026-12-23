export function AmountRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div
      className={`flex items-baseline justify-between gap-6 border-t border-line py-3 ${
        strong ? "font-heading text-xl font-semibold" : ""
      }`}
    >
      <dt className={strong ? "" : "text-muted"}>{label}</dt>
      <dd className="shrink-0 whitespace-nowrap text-right">{value}</dd>
    </div>
  );
}
