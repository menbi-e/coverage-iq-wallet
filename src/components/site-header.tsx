import Link from "next/link";
import type { ReactNode } from "react";
import { LanguageSwitch } from "./language-switch";

export function SiteHeader({ home = "/", children }: { home?: string; children?: ReactNode }) {
  return (
    <header className="border-b border-line print:hidden">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 px-5 py-3 sm:px-8">
        <Link href={home} className="flex min-h-11 items-center font-heading text-lg font-semibold tracking-tight">
          Coverage IQ Wallet
        </Link>
        {children ?? <LanguageSwitch />}
      </div>
    </header>
  );
}
