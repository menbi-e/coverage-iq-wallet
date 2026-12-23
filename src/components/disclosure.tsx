import type { ReactNode } from "react";

/** A button that opens a second step, for things that can't be undone. */
export function Disclosure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="border border-line bg-white">
      <summary className="flex min-h-12 cursor-pointer items-center px-5 py-2 font-semibold">{label}</summary>
      <div className="border-t border-line p-5">{children}</div>
    </details>
  );
}
