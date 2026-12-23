"use client";

import { createContext, useContext, type ReactNode } from "react";
import { EN, type T } from "@/lib/i18n";

export const Language = createContext<T>(EN);

/** The words for a component that runs in the browser. On the server: getT(). */
export const useT = () => useContext(Language);

export function English({ children }: { children: ReactNode }) {
  return <Language value={EN}>{children}</Language>;
}
