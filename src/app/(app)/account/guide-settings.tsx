"use client";

import { ActionForm } from "@/components/form";
import { useT } from "@/components/language";
import { setGuide } from "./actions";

export function GuideSettings({ isOn }: { isOn: boolean }) {
  const t = useT();
  return (
    <ActionForm
      key={String(isOn)}
      action={setGuide}
      submitLabel={isOn ? t("Turn Sila off") : t("Turn Sila on")}
      pendingLabel={t("Saving...")}
      submitVariant="outline"
    >
      <input type="hidden" name="guide" value={isOn ? "off" : "on"} />
    </ActionForm>
  );
}
