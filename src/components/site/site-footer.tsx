import { getTranslations } from "next-intl/server";
import { PARENT_COMPANY, SOCIAL_LINKS } from "@/contracts/brand";
import type { Locale } from "@/contracts/locale";
import { SUPPORT_EMAIL } from "@/contracts/support";
import { Link } from "@/i18n/navigation";
import { CookieSettingsButton } from "./cookie-consent";
import { LogoPlate } from "./public-header";

const COLUMNS = [
  {
    key: "product",
    links: [
      ["freeReport", "/product/free-report"],
      ["fullReport", "/product/full-report"],
      ["pricing", "/pricing"],
      ["enterprise", "/enterprise"],
    ],
  },
  {
    key: "company",
    links: [
      ["about", "/about"],
      ["mediaKit", "/media-kit"],
      ["contact", "/contact"],
    ],
  },
  {
    key: "legal",
    links: [
      ["terms", "/legal/terms"],
      ["privacy", "/privacy"],
      ["refunds", "/legal/refunds"],
      ["acceptableUse", "/legal/acceptable-use"],
    ],
  },
] as const;

/**
 * Public website footer (LL-CR-2026-1225-001, LF-006): brand and description, Adbyrd's
 * social links, product/company/legal columns, headquarters, a call to action and a
 * bottom bar with the copyright and privacy links.
 */
export async function SiteFooter({ locale }: { locale: Locale }) {
  const [t, tNav] = await Promise.all([
    getTranslations({ locale, namespace: "site.footer" }),
    getTranslations({ locale, namespace: "site.nav" }),
  ]);
  const year = process.env.NEXT_PUBLIC_BUILD_YEAR ?? "";
  const linkClass =
    "inline-flex min-h-11 items-center text-neutral-0 underline-offset-4 hover:underline";
  const heading =
    "text-sm font-semibold tracking-wide text-orange-500 uppercase";
  return (
    <footer className="on-ink mt-auto bg-ink-900 text-neutral-0">
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <LogoPlate className="h-7" />
          <p className="mt-4 max-w-sm text-ink-300">{t("tagline")}</p>
          <a
            href={PARENT_COMPANY.site}
            className="mt-3 inline-flex min-h-11 items-center font-semibold text-neutral-0 underline underline-offset-4"
          >
            {t("poweredBy")}
          </a>
          <h2 className={`${heading} mt-6`}>{t("social.title")}</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {SOCIAL_LINKS.map((s) => (
              <li key={s.key}>
                <a
                  href={s.href}
                  rel="noopener noreferrer"
                  target="_blank"
                  className="inline-flex min-h-11 items-center rounded-full border border-ink-700 px-4 text-sm font-semibold text-neutral-0 hover:bg-ink-800"
                >
                  {s.label}
                  <span className="sr-only"> {t("social.newTab")}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 lg:col-span-8 lg:grid-cols-4">
          {COLUMNS.map((c) => (
            <nav key={c.key} aria-label={t(`${c.key}.title`)}>
              <h2 className={heading}>{t(`${c.key}.title`)}</h2>
              <ul className="mt-3 flex flex-col">
                {c.links.map(([key, href]) => (
                  <li key={key}>
                    <Link href={href} className={linkClass}>
                      {t(`${c.key}.${key}`)}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
          <div className="col-span-2 lg:col-span-1">
            <h2 className={heading}>{t("hq.title")}</h2>
            <address className="mt-3 flex flex-col gap-1 text-neutral-0 not-italic">
              <span>{PARENT_COMPANY.name}</span>
              {PARENT_COMPANY.address.map((line) => (
                <span key={line} className="text-ink-300">
                  {line}
                </span>
              ))}
              <a href={PARENT_COMPANY.phoneHref} className={linkClass}>
                {PARENT_COMPANY.phoneDisplay}
              </a>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className={`${linkClass} [overflow-wrap:anywhere]`}
              >
                {SUPPORT_EMAIL}
              </a>
            </address>
          </div>
        </div>
      </div>
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col items-start justify-between gap-4 rounded-2xl bg-ink-800 p-6 sm:flex-row sm:items-center">
          <p className="font-display text-xl font-bold">{t("ctaTitle")}</p>
          <Link
            href="/register"
            className="inline-flex min-h-11 items-center rounded-full bg-orange-500 px-5 font-semibold text-navy-900 hover:bg-orange-600"
          >
            {tNav("cta")}
          </Link>
        </div>
      </div>
      <div className="mx-auto mt-10 flex w-full max-w-6xl flex-col gap-2 border-t border-ink-700 px-4 py-6 text-sm text-ink-300 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>{t("copyright", { year })}</p>
        <ul className="flex flex-wrap items-center gap-x-5">
          <li>
            <Link href="/privacy" className={linkClass}>
              {t("legal.privacy")}
            </Link>
          </li>
          <li>
            <Link href="/legal/terms" className={linkClass}>
              {t("legal.terms")}
            </Link>
          </li>
          <li>
            <Link href="/privacy#cookies" className={linkClass}>
              {t("privacyChoices")}
            </Link>
          </li>
          <li className="text-neutral-0">
            <CookieSettingsButton label={t("cookieSettings")} />
          </li>
        </ul>
      </div>
    </footer>
  );
}
