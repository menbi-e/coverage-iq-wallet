import type { Metadata } from "next";
import { AuthHeading } from "@/components/auth-heading";
import { ActionForm } from "@/components/form";
import { TextLink } from "@/components/text-link";
import { inviteOffer, isInviteCode } from "@/lib/invites";
import { formatAed } from "@/lib/money";
import { signUp } from "../actions";

export const metadata: Metadata = { title: "Sign up" };

export default async function SignUpPage({ searchParams }: PageProps<"/signup">) {
  const { ref } = await searchParams;
  const code = isInviteCode(ref) ? ref : null;
  const offer = code && (await inviteOffer(code));
  return (
    <>
      <AuthHeading title="Sign up" text="Create an account for your company. It takes about a minute." />
      {offer && (
        <p className="mb-8 border border-accent bg-white p-4">
          You were invited. If your company is new to us and your first top-up is{" "}
          {formatAed(offer.min_topup_fils)} or more, you get {formatAed(offer.reward_fils)} of bonus credit.
        </p>
      )}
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
      >
        {offer && <input type="hidden" name="invite_code" value={code} />}
      </ActionForm>
      <p className="mt-8 flex flex-wrap items-center gap-x-2 text-muted">
        Already have an account? <TextLink href="/login">Log in</TextLink>
      </p>
    </>
  );
}
