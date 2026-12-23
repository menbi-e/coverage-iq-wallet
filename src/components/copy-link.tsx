"use client";

import { useRef, useState } from "react";
import { useT } from "@/components/language";
import { Button } from "./button";
import { INPUT } from "./input-style";

/** A link with a copy button. If copying isn't allowed, the link gets selected. */
export function CopyLink({ label, href }: { label: string; href: string }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");

  async function copy() {
    input.current?.select();
    try {
      await navigator.clipboard.writeText(href);
      setMessage(t("Copied. Paste it in a message."));
    } catch {
      setMessage(t("The link is selected. Copy it from there."));
    }
  }

  return (
    <div className="flex max-w-xl flex-col gap-3">
      <label className="flex flex-col gap-2 font-semibold">
        {label}
        <input
          ref={input}
          dir="ltr"
          readOnly value={href} className={INPUT} onFocus={(event) => event.target.select()} />
      </label>
      <Button type="button" onClick={copy} className="w-full sm:w-auto sm:self-start">
        {t("Copy link")}
      </Button>
      <p role="status" className="text-sm text-muted">
        {message}
      </p>
    </div>
  );
}
