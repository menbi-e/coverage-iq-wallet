import type { ReactNode } from "react";

/** What a list shows when there is nothing in it. */
export function EmptyBox({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border border-line p-6 sm:p-10">
      <h2 className="text-2xl">{title}</h2>
      <p className="mt-4 max-w-xl text-muted">{children}</p>
    </div>
  );
}
