"use client";

import { useFormStatus } from "react-dom";
import { logOut } from "@/app/(auth)/actions";
import { useT } from "@/components/language";
import { Button } from "./button";

export function LogOutButton({ variant }: { variant?: "outline" }) {
  return (
    <form action={logOut}>
      <LogOutSubmit variant={variant} />
    </form>
  );
}

function LogOutSubmit({ variant }: { variant?: "outline" }) {
  const t = useT();
  const { pending } = useFormStatus();
  const label = pending ? t("Logging out...") : t("Log out");
  if (variant)
    return (
      <Button type="submit" variant={variant} disabled={pending}>
        {label}
      </Button>
    );
  return (
    <button
      type="submit"
      disabled={pending}
      className="flex min-h-11 items-center font-semibold underline-offset-4 hover:underline"
    >
      {label}
    </button>
  );
}
