import type { Metadata } from "next";
import { ActionForm } from "@/components/form";
import { requireUser } from "@/lib/auth";
import { updateAccount } from "./actions";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const { profile } = await requireUser();

  return (
    <div className="max-w-md">
      <h1 className="text-4xl sm:text-5xl">Account</h1>
      <p className="mt-4 mb-10 break-words text-muted">You are logged in as {profile.email}.</p>
      <ActionForm
        action={updateAccount}
        submitLabel="Save changes"
        pendingLabel="Saving..."
        fields={[
          {
            name: "full_name",
            label: "Full name",
            autoComplete: "name",
            maxLength: 120,
            defaultValue: profile.full_name,
          },
          {
            name: "company_name",
            label: "Company name",
            autoComplete: "organization",
            maxLength: 120,
            defaultValue: profile.company.name,
          },
        ]}
      />
    </div>
  );
}
