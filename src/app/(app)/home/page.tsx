import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ButtonLink } from "@/components/button";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Home" };

export default async function HomePage() {
  const { profile } = await requireUser();
  if (profile.role === "admin") redirect("/admin");

  return (
    <div className="flex flex-col gap-10">
      <h1 className="text-4xl break-words sm:text-5xl">Hello, {profile.company.name}</h1>
      <section className="bg-black-area p-6 text-paper sm:p-10">
        <h2 className="font-sans text-base font-semibold tracking-normal">Your balance</h2>
        <p className="mt-4 font-heading text-6xl font-semibold tracking-tight sm:text-7xl">0 AED</p>
        <p className="mt-6 text-paper/75">Your credit stays yours until your story is live.</p>
      </section>
      <section className="border border-line p-6 sm:p-10">
        <h2 className="text-2xl">Your account is ready</h2>
        <p className="mt-4 max-w-xl text-muted">
          You have no credit and no placements yet. Take a moment to check that
          your name and company name are right.
        </p>
        <ButtonLink href="/account" className="mt-8 w-full sm:w-auto">
          Check my details
        </ButtonLink>
      </section>
    </div>
  );
}
