import { LogOutButton } from "@/components/log-out-button";
import { NavLink } from "@/components/nav-link";
import { SiteHeader } from "@/components/site-header";
import { requireUser } from "@/lib/auth";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { profile } = await requireUser();
  const home =
    profile.role === "admin"
      ? { href: "/admin", label: "Clients" }
      : { href: "/home", label: "Home" };

  return (
    <>
      <SiteHeader home={home.href}>
        <nav aria-label="Main" className="flex items-center gap-6">
          <NavLink href={home.href}>{home.label}</NavLink>
          <NavLink href="/account">Account</NavLink>
          <LogOutButton />
        </nav>
      </SiteHeader>
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-12 sm:px-8 sm:py-16">
        {children}
      </main>
    </>
  );
}
