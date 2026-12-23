"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Reloads the page's data every 3 seconds, for up to 2 minutes. */
export function KeepChecking() {
  const router = useRouter();

  useEffect(() => {
    let checks = 0;
    const timer = setInterval(() => {
      router.refresh();
      checks += 1;
      if (checks >= 40) clearInterval(timer);
    }, 3_000);
    return () => clearInterval(timer);
  }, [router]);

  return null;
}
