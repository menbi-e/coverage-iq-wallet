"use client";

import { useT } from "@/components/language";
export function PageLoading() {
  const t = useT();
  return (
    <div role="status" className="flex flex-col gap-8">
      <span className="sr-only">{t("Loading")}</span>
      <div className="h-12 w-3/4 max-w-md animate-pulse bg-line motion-reduce:animate-none" />
      <div className="h-48 w-full animate-pulse bg-line motion-reduce:animate-none" />
    </div>
  );
}
