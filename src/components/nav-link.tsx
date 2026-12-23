"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({ href, children }: { href: string; children: string }) {
  const current = usePathname() === href;
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`flex min-h-11 items-center font-semibold decoration-accent decoration-2 underline-offset-8 hover:underline ${
        current ? "underline" : ""
      }`}
    >
      {children}
    </Link>
  );
}
