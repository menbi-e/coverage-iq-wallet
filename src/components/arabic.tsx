"use client";

import type { ReactNode } from "react";
import { ARABIC } from "@/lib/i18n/arabic";
import { Language } from "./language";

/** In its own file, so only people who read Arabic download the Arabic texts. */
export function Arabic({ children }: { children: ReactNode }) {
  return <Language value={ARABIC}>{children}</Language>;
}
