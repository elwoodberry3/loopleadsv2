import Image from "next/image";
import { getLocale, getTranslations } from "next-intl/server";
import { LOCALE_NAMES } from "@/content/locales";
import type { Locale } from "@/contracts/locale";
import { Link, getPathname } from "@/i18n/navigation";
import { LanguageSwitcher } from "./language-switcher";

type Props = {
  /** This page's path without a language prefix, e.g. "/check". */
  path?: string;
  /** Languages that may be offered here (unreviewed ones are hidden in production). */
  locales?: readonly Locale[];
};

export async function SiteHeader({ path = "/", locales = [] }: Props) {
  const [t, current] = await Promise.all([
    getTranslations("header"),
    getLocale() as Promise<Locale>,
  ]);
  const links = locales.map((locale) => ({
    locale,
    label: LOCALE_NAMES[locale],
    // Always prefixed, so the proxy records the choice before redirecting (ADR-0005).
    href: getPathname({ href: path, locale, forcePrefix: true }),
    current: locale === current,
  }));
  return (
    <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
      <Link
        href="/"
        aria-label={t("homeLabel")}
        className="inline-flex rounded-md"
      >
        {/* Brand asset: referenced as-is, never recolored. */}
        <Image
          src="/loopleads_brand.svg"
          alt="LoopLeads"
          width={140}
          height={35}
          unoptimized
          priority
          className="h-8"
          style={{ width: "auto" }}
        />
      </Link>
      {links.length > 1 ? (
        <LanguageSwitcher label={t("languageNav")} links={links} />
      ) : null}
    </header>
  );
}
