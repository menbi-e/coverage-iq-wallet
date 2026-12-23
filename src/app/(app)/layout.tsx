import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { MainMenu } from "@/components/main-menu";
import { SilaChat } from "@/components/sila-chat";
import { SiteHeader } from "@/components/site-header";
import { requireUser } from "@/lib/auth";
import { runBackgroundWork } from "@/lib/email/send";
import type { Phrase } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { countUnread } from "@/lib/notifications";

const ADMIN_LINKS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/clients", label: "Clients" },
  { href: "/admin/stories", label: "Stories" },
  { href: "/admin/refunds", label: "Refunds" },
  { href: "/admin/publications", label: "Publications" },
  { href: "/admin/promos", label: "Promo codes" },
  { href: "/admin/rules", label: "Rules" },
  { href: "/admin/audit", label: "Audit log" },
];
const CLIENT_LINKS: { href: string; label: Phrase }[] = [
  { href: "/home", label: "Home" },
  { href: "/publications", label: "Publications" },
  { href: "/planner", label: "Planner" },
  { href: "/stories", label: "My stories" },
  { href: "/rewards", label: "Rewards" },
  { href: "/transactions", label: "Transactions" },
];

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { supabase, profile } = await requireUser();
  // Every action refreshes this layout, so its emails go out right after it has
  // answered. Emails that failed before get their next try here too.
  after(() => runBackgroundWork());
  const isAdmin = profile.role === "admin";
  const t = await getT();
  const language = isAdmin ? "en" : profile.language;
  if (language && language !== t.lang)
    redirect(`/language?back=${encodeURIComponent((await headers()).get("x-path") ?? "/")}`);
  const links = isAdmin ? ADMIN_LINKS : CLIENT_LINKS.map(({ href, label }) => ({ href, label: t(label) }));

  return (
    <>
      <SiteHeader home={links[0].href}>
        <MainMenu links={links} unread={isAdmin ? null : await countUnread(supabase)} />
      </SiteHeader>
      <main id="content" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-5 py-12 sm:px-8 sm:py-16">
        {children}
      </main>
      {/* A change of language starts a new chat. */}
      {!isAdmin && profile.guide_on && <SilaChat key={t.lang} />}
    </>
  );
}
