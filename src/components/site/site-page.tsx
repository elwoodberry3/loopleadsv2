import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { CookieConsent } from "@/components/site/cookie-consent";
import { PublicHeader } from "@/components/site/public-header";
import { SiteFooter } from "@/components/site/site-footer";
import type { Locale } from "@/contracts/locale";
import { getPathname } from "@/i18n/navigation";

/**
 * Header, footer and cookie banner of every public page (LL-CR-2026-1225-001), around a
 * page that brings its own <main>.
 */
export async function PublicShell({
  locale,
  path,
  locales,
  children,
}: {
  locale: Locale;
  path: string;
  locales: readonly Locale[];
  children: ReactNode;
}) {
  const t = await getTranslations({ locale, namespace: "cookieConsent" });
  return (
    <>
      <PublicHeader locale={locale} path={path} locales={locales} />
      {children}
      <SiteFooter locale={locale} />
      <CookieConsent
        privacyHref={getPathname({ href: "/privacy#cookies", locale })}
        copy={{
          label: t("label"),
          title: t("title"),
          body: t("body"),
          privacyLink: t("privacyLink"),
          acceptAll: t("acceptAll"),
          rejectNonEssential: t("rejectNonEssential"),
          settings: t("settings"),
          save: t("save"),
          essentialTitle: t("essentialTitle"),
          essentialBody: t("essentialBody"),
          alwaysOn: t("alwaysOn"),
          analyticsTitle: t("analyticsTitle"),
          analyticsBody: t("analyticsBody"),
        }}
      />
    </>
  );
}

/** Shell for every public website page (S7): the public shell around a centred <main>. */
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
    <PublicShell locale={locale} path={path} locales={locales}>
      <main
        className={`mx-auto w-full flex-1 px-4 pt-8 pb-20 sm:px-6 ${narrow ? "max-w-3xl" : "max-w-6xl"}`}
      >
        {children}
      </main>
    </PublicShell>
  );
}

/**
 * A page title block: eyebrow, h1 and intro. As the first thing in a page's <main> it is
 * a dark band running edge to edge (LL-CR-2026-1225-001, D3); `plain` keeps it inline.
 */
export function PageIntro({
  eyebrow,
  title,
  intro,
  plain = false,
}: {
  eyebrow?: string;
  title: string;
  intro?: ReactNode;
  plain?: boolean;
}) {
  if (plain)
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
  return (
    <header className="on-ink bleed relative -mt-8 overflow-hidden bg-ink-900 pt-12 pb-14 text-neutral-0 sm:pt-16 sm:pb-20">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 right-0 h-72 w-72 rounded-full bg-orange-500/20 blur-3xl"
      />
      <div className="motion-rise relative max-w-3xl">
        {eyebrow ? (
          <p className="inline-flex rounded-full border border-ink-700 bg-ink-900 px-3 py-1 text-sm font-semibold tracking-wide text-orange-500 uppercase">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-balance sm:text-5xl">
          {title}
        </h1>
        {intro ? (
          <p className="mt-4 text-lg text-pretty text-ink-300">{intro}</p>
        ) : null}
      </div>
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

/** A bullet list from the message catalog, stored as {"1": "...", "2": "..."} (key parity). */
export function listItems(raw: unknown): string[] {
  return raw && typeof raw === "object"
    ? Object.values(raw as Record<string, unknown>).filter(
        (v): v is string => typeof v === "string",
      )
    : [];
}
