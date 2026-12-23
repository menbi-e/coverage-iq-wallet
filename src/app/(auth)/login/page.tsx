import type { Metadata } from "next";
import { AuthHeading } from "@/components/auth-heading";
import { ActionForm, Notice } from "@/components/form";
import { TextLink } from "@/components/text-link";
import { logIn } from "../actions";

export const metadata: Metadata = { title: "Log in" };

export default async function LogInPage({ searchParams }: PageProps<"/login">) {
  const { problem } = await searchParams;

  return (
    <>
      <AuthHeading title="Log in" text="Welcome back." />
      {problem === "link" && (
        <div className="mb-6">
          <Notice tone="error">
            We couldn&apos;t log you in with that link. It may be old or already
            used. If you have confirmed your email, log in below.
          </Notice>
        </div>
      )}
      <ActionForm
        action={logIn}
        submitLabel="Log in"
        pendingLabel="Logging in..."
        fields={[
          { name: "email", label: "Email", type: "email", autoComplete: "email" },
          { name: "password", label: "Password", type: "password", autoComplete: "current-password" },
        ]}
      />
      <div className="mt-6 flex flex-col items-start gap-1 text-muted">
        <TextLink href="/forgot-password">Forgot your password?</TextLink>
        <p className="flex flex-wrap items-center gap-x-2">
          New here? <TextLink href="/signup">Sign up</TextLink>
        </p>
      </div>
    </>
  );
}
