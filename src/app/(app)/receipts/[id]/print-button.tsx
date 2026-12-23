"use client";

import { Button } from "@/components/button";
import { useT } from "@/components/language";

export function PrintButton() {
  const t = useT();
  return (
    <Button type="button" onClick={() => window.print()} className="print:hidden">
      {t("Print or save as PDF")}
    </Button>
  );
}
