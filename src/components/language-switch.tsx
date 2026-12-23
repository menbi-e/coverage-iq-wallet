"use client";

import { useFormStatus } from "react-dom";
import { switchLanguage } from "@/app/language/actions";
import { useT } from "./language";

/** Shows the other language, in that language. */
export function LanguageSwitch() {
  const other = useT().lang === "en" ? "ar" : "en";
  return (
    <form action={switchLanguage} data-language>
      <input type="hidden" name="language" value={other} />
      <SwitchButton lang={other} />
    </form>
  );
}

function SwitchButton({ lang }: { lang: "en" | "ar" }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      lang={lang}
      disabled={pending}
      className="flex min-h-11 min-w-11 items-center font-semibold underline-offset-4 hover:underline"
    >
      {lang === "ar" ? "العربية" : "English"}
    </button>
  );
}
