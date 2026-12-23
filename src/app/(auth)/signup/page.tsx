import type { Metadata } from "next";
import { AuthHeading } from "@/components/auth-heading";
import { ActionForm } from "@/components/form";
import { TextLink } from "@/components/text-link";
import { signUp } from "../actions";

export const metadata: Metadata = { title: "Sign up" };

export default function SignUpPage() {
  return (
    <>
      <AuthHeading title="Sign up" text="Create an account for your company. It takes about a minute." />
      <ActionForm
        action={signUp}
        submitLabel="Create account"
        pendingLabel="Creating your account..."
        fields={[
          { name: "full_name", label: "Full name", autoComplete: "name", maxLength: 120 },
          { name: "company_name", label: "Company name", autoComplete: "organization", maxLength: 120 },
          { name: "email", label: "Email", type: "email", autoComplete: "email" },
          {
            name: "password",
            label: "Password",
            type: "password",
            autoComplete: "new-password",
            hint: "At least 8 characters.",
          },
        ]}
      />
      <p className="mt-8 flex flex-wrap items-center gap-x-2 text-muted">
        Already have an account? <TextLink href="/login">Log in</TextLink>
      </p>
    </>
  );
}
