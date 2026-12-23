import { MainMenu } from "@/components/main-menu";
import { SiteHeader } from "@/components/site-header";
import { requireUser } from "@/lib/auth";
import { countUnread } from "@/lib/notifications";

const ADMIN_LINKS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/clients", label: "Clients" },
  { href: "/admin/stories", label: "Stories" },
  { href: "/admin/refunds", label: "Refunds" },
  { href: "/admin/publications", label: "Publications" },
  { href: "/admin/rules", label: "Rules" },
  { href: "/admin/audit", label: "Audit log" },
];
const CLIENT_LINKS = [
  { href: "/home", label: "Home" },
  { href: "/publications", label: "Publications" },
  { href: "/stories", label: "My stories" },
  { href: "/transactions", label: "Transactions" },
];

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { supabase, profile } = await requireUser();
  const isAdmin = profile.role === "admin";
  const links = isAdmin ? ADMIN_LINKS : CLIENT_LINKS;

  return (
    <>
      <SiteHeader home={links[0].href}>
        <MainMenu links={links} unread={isAdmin ? null : await countUnread(supabase)} />
      </SiteHeader>
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-12 sm:px-8 sm:py-16">
        {children}
      </main>
    </>
  );
}
