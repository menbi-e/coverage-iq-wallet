import type { ReactNode } from "react";
import { SiteHeader } from "./site-header";

/** A full page with one short message and what to do next. */
export function MessagePage({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main id="content" tabIndex={-1} className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-start justify-center gap-6 px-5 py-20 sm:px-8">
        <h1 className="text-4xl sm:text-5xl">{title}</h1>
        <p className="max-w-lg text-lg text-muted">{text}</p>
        {children}
      </main>
    </>
  );
}
