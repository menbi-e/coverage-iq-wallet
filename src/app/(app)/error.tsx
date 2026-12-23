"use client";

import { useEffect } from "react";
import { Button } from "@/components/button";
import { useT } from "@/components/language";

/** A problem on one page. The menu stays, so people can go somewhere else. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useT();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex flex-col items-start gap-6">
      <h1 className="text-4xl sm:text-5xl">{t("Something went wrong.")}</h1>
      <p className="max-w-lg text-lg text-muted">
        {t("This is a problem on our side. Nothing was changed. Please try again in a moment.")}
      </p>
      <Button onClick={() => retry()}>{t("Try again")}</Button>
    </div>
  );
}
