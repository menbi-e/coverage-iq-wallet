"use client";

import { ActionForm } from "@/components/form";
import { setGuide } from "./actions";

export function GuideSettings({ isOn }: { isOn: boolean }) {
  return (
    <ActionForm
      key={String(isOn)}
      action={setGuide}
      submitLabel={isOn ? "Turn Sila off" : "Turn Sila on"}
      pendingLabel="Saving..."
      submitVariant="outline"
    >
      <input type="hidden" name="guide" value={isOn ? "off" : "on"} />
    </ActionForm>
  );
}
