/** Long rows may wrap, but never between a number and its AED or sign. */
const keepTogether = (value: string) =>
  value.replace(/ (AED|درهم)/g, "\u00a0$1").replace(/^([-+]) /, "$1\u00a0");

export function AmountRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div
      className={`flex items-baseline justify-between gap-6 border-t border-line py-3 ${
        strong ? "font-heading text-xl font-semibold" : ""
      }`}
    >
      <dt className={strong ? "" : "text-muted"}>{label}</dt>
      <dd className="max-w-[70%] text-end break-words">{keepTogether(value)}</dd>
    </div>
  );
}
