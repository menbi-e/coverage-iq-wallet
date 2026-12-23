import type { Metadata } from "next";
import { Archivo, Manrope } from "next/font/google";
import { connection } from "next/server";
import type { CSSProperties } from "react";
import { preload } from "react-dom";
import { Arabic } from "@/components/arabic";
import { English } from "@/components/language";
import { getT } from "@/lib/i18n/server";
import "./globals.css";

const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"] });
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"] });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: { default: "Coverage IQ Wallet", template: "%s | Coverage IQ Wallet" },
    description: t("Your credit stays yours until your story is live."),
  };
}

/** Only for Arabic letters, so Latin letters and digits look the same in both languages. */
const ARABIC_FONT = "/fonts/readex-pro-arabic.woff2";
const ARABIC_FONTS = {
  "--font-archivo": `"Readex Pro", ${archivo.style.fontFamily}`,
  "--font-manrope": `"Readex Pro", ${manrope.style.fontFamily}`,
} as CSSProperties;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Every page is made per visit, because its scripts carry a one-time code
  // (see src/proxy.ts).
  await connection();
  const t = await getT();
  const isArabic = t.lang === "ar";
  if (isArabic) preload(ARABIC_FONT, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  const Language = isArabic ? Arabic : English;
  return (
    <html
      lang={t.lang}
      dir={isArabic ? "rtl" : "ltr"}
      style={isArabic ? ARABIC_FONTS : undefined}
      className={`${archivo.variable} ${manrope.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:start-2 focus:z-10 focus:flex focus:min-h-11 focus:items-center focus:bg-ink focus:px-4 focus:font-semibold focus:text-paper"
        >
          {t("Skip to content")}
        </a>
        <Language>{children}</Language>
      </body>
    </html>
  );
}
