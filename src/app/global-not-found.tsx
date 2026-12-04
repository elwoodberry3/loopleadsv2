import type { Metadata } from "next";
import Link from "next/link";
import { fontClassName } from "@/styles/fonts";
import "@/styles/globals.css";

export const metadata: Metadata = {
  title: "Page not found — LoopLeads",
  robots: { index: false },
};

/** 404 for URLs that match no route at all (the language is unknown here). */
export default function GlobalNotFound() {
  return (
    <html lang="en" className={`${fontClassName} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-4 px-4 py-16">
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-navy-900">
            Page not found
          </h1>
          <p className="text-lg text-slate-500" lang="es">
            Página no encontrada.
          </p>
          <p>
            <Link
              href="/"
              className="font-medium text-navy-900 underline underline-offset-2"
            >
              LoopLeads
            </Link>
          </p>
        </main>
      </body>
    </html>
  );
}
