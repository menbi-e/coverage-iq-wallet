import type { Metadata } from "next";
import { Archivo, Manrope } from "next/font/google";
import { connection } from "next/server";
import "./globals.css";

const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"] });
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Coverage IQ Wallet", template: "%s | Coverage IQ Wallet" },
  description: "Your credit stays yours until your story is live.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Every page is made per visit, because its scripts carry a one-time code
  // (see src/proxy.ts).
  await connection();
  return (
    <html
      lang="en"
      className={`${archivo.variable} ${manrope.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:flex focus:min-h-11 focus:items-center focus:bg-ink focus:px-4 focus:font-semibold focus:text-paper"
        >
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
