import type { ReactNode } from "react";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteNav } from "@/components/site/site-nav";
import { SiteHeader } from "@/components/ui/site-header";
import type { Locale } from "@/contracts/locale";

/** Shell for every public website page (S7): header, main navigation, content, footer. */
export async function SitePage({
  locale,
  path,
  locales,
  children,
  narrow = false,
}: {
  locale: Locale;
  path: string;
  locales: readonly Locale[];
  children: ReactNode;
  narrow?: boolean;
}) {
  return (
    <>
      <SiteHeader path={path} locales={locales} />
      <SiteNav locale={locale} current={path} />
      <main
        className={`mx-auto w-full flex-1 px-4 pt-8 pb-20 sm:px-6 ${narrow ? "max-w-3xl" : "max-w-6xl"}`}
      >
        {children}
      </main>
      <SiteFooter locale={locale} />
    </>
  );
}

/** A page title block: eyebrow, h1 and intro. */
export function PageIntro({
  eyebrow,
  title,
  intro,
}: {
  eyebrow?: string;
  title: string;
  intro?: ReactNode;
}) {
  return (
    <header className="motion-rise max-w-3xl">
      {eyebrow ? (
        <p className="text-sm font-semibold tracking-wide text-orange-700 uppercase">
          {eyebrow}
        </p>
      ) : null}
      <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-balance text-navy-900 sm:text-5xl">
        {title}
      </h1>
      {intro ? (
        <p className="mt-4 text-lg text-pretty text-slate-500">{intro}</p>
      ) : null}
    </header>
  );
}

/** A titled section with an id for its heading. */
export function Section({
  id,
  title,
  intro,
  children,
}: {
  id: string;
  title: string;
  intro?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-title`} className="reveal mt-16">
      <h2
        id={`${id}-title`}
        className="font-display text-2xl font-bold tracking-tight text-navy-900 sm:text-3xl"
      >
        {title}
      </h2>
      {intro ? <p className="mt-2 max-w-3xl text-slate-500">{intro}</p> : null}
      {children}
    </section>
  );
}

/** Bullet list for page copy. */
export function Bullets({ items }: { items: readonly string[] }) {
  return (
    <ul className="mt-4 flex max-w-3xl flex-col gap-2">
      {items.map((item) => (
        <li key={item} className="flex gap-3 text-navy-900">
          <span
            aria-hidden="true"
            className="mt-2 h-2 w-2 shrink-0 rounded-full bg-orange-500"
          />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** "Draft, under legal review" notice for legal pages until counsel approves them. */
export function DraftNotice({ children }: { children: ReactNode }) {
  return (
    <p
      role="note"
      className="mt-4 rounded-xl bg-orange-100 p-3 text-sm font-semibold text-orange-700"
    >
      {children}
    </p>
  );
}

/** A bullet list from the message catalog, stored as {"1": "...", "2": "..."} (key parity). */
export function listItems(raw: unknown): string[] {
  return raw && typeof raw === "object"
    ? Object.values(raw as Record<string, unknown>).filter(
        (v): v is string => typeof v === "string",
      )
    : [];
}
