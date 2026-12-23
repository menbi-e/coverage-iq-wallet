"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useT } from "@/components/language";
import { LanguageSwitch } from "./language-switch";
import { LogOutButton } from "./log-out-button";

/**
 * In a row on a laptop, behind a Menu button on a phone. `unread` is null for
 * people without notifications.
 */
export function MainMenu({
  links,
  unread,
}: {
  links: { href: string; label: string }[];
  unread: number | null;
}) {
  const t = useT();
  const pathname = usePathname();
  // Remembers where it was opened, so it closes by itself on the next page.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const [latest, setLatest] = useState<number | null>(null);
  const isOpen = openedOn === pathname;
  const hasNotifications = unread !== null;
  const count = latest ?? unread ?? 0;

  // The menu stays in place between pages, so it asks for the count again.
  useEffect(() => {
    if (!hasNotifications) return;
    let stopped = false;
    const check = async () => {
      try {
        const response = await fetch("/notifications/count");
        const data = await response.json();
        if (!stopped && typeof data.unread === "number") setLatest(data.unread);
      } catch {
        // Keep the last count.
      }
    };
    check();
    window.addEventListener("focus", check);
    return () => {
      stopped = true;
      window.removeEventListener("focus", check);
    };
  }, [pathname, hasNotifications, unread]);

  const current = [...links.map(({ href }) => href), "/notifications", "/account"]
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];

  const item = (href: string, label: string, extra?: string) => (
    <Link
      key={href}
      href={href}
      aria-current={current === href ? "page" : undefined}
      className={`flex min-h-11 items-center font-semibold decoration-accent decoration-2 underline-offset-8 hover:underline ${
        current === href ? "underline" : ""
      }`}
    >
      {label}
      {extra}
    </Link>
  );

  return (
    <>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls="main-menu"
        onClick={() => setOpenedOn(isOpen ? null : pathname)}
        className="flex min-h-11 items-center border border-ink px-4 font-semibold xl:hidden"
      >
        {isOpen ? t("Close") : t("Menu")}
        {!isOpen && count > 0 && <span className="ms-2 text-accent">{t.n("new_count", count)}</span>}
      </button>
      <nav
        id="main-menu"
        aria-label={t("Main")}
        className={`${isOpen ? "flex" : "hidden"} w-full flex-col pt-3 xl:flex xl:w-auto xl:flex-row xl:items-center xl:pt-0 ${
          // Clients also have the language switch, and all of it fits on one line.
          hasNotifications ? "xl:gap-4" : "xl:gap-5"
        }`}
      >
        {links.map(({ href, label }) => item(href, label))}
        {hasNotifications && item("/notifications", t("Notifications"), count > 0 ? ` (${count})` : "")}
        {item("/account", t("Account"))}
        {hasNotifications && <LanguageSwitch />}
        <LogOutButton />
      </nav>
    </>
  );
}
