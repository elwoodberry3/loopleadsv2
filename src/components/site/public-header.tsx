import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { LOCALE_NAMES } from "@/content/locales";
import type { Locale } from "@/contracts/locale";
import { Link, getPathname } from "@/i18n/navigation";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import { MobileMenu } from "./mobile-menu";

const LINKS = [
  { key: "product", href: "/product" },
  { key: "pricing", href: "/pricing" },
  { key: "enterprise", href: "/enterprise" },
  { key: "about", href: "/about" },
] as const;

/** The LoopLeads logo on a light plate: its colours are never changed, and its grey
 *  half would not be readable on the dark header (1.5:1). */
export function LogoPlate({ className = "h-6" }: { className?: string }) {
  return (
    <span className="inline-flex rounded-lg bg-neutral-0 px-3 py-2">
      <Image
        src="/loopleads_brand.svg"
        alt="LoopLeads"
        width={140}
        height={35}
        unoptimized
        priority
        className={className}
        style={{ width: "auto" }}
      />
    </span>
  );
}

/**
 * Public website header (LL-CR-2026-1225-001, LF-002/LF-003): dark, sticky on every public
 * page. Desktop shows the links inline; phones get the menu button.
 */
export async function PublicHeader({
  locale,
  path,
  locales,
}: {
  locale: Locale;
  path: string;
  locales: readonly Locale[];
}) {
  const [t, tHeader] = await Promise.all([
    getTranslations({ locale, namespace: "site.nav" }),
    getTranslations({ locale, namespace: "header" }),
  ]);
  const languages = locales.map((l) => ({
    locale: l,
    label: LOCALE_NAMES[l],
    // Always prefixed, so the proxy records the choice before redirecting (ADR-0005).
    href: getPathname({ href: path, locale: l, forcePrefix: true }),
    current: l === locale,
  }));
  // Display is set per use (inline-flex, or hidden until a breakpoint): never both here.
  const linkBase =
    "min-h-11 items-center rounded-full px-3 font-semibold text-neutral-0 hover:bg-ink-800";
  const link = `inline-flex ${linkBase}`;
  const current = (href: string) =>
    path === href || path.startsWith(`${href}/`);
  const ctaBase =
    "min-h-11 items-center rounded-full bg-orange-500 px-4 font-semibold text-navy-900 hover:bg-orange-600";
  const cta = `inline-flex ${ctaBase}`;
  return (
    <header className="on-ink sticky top-0 z-40 border-b border-ink-700 bg-ink-900 text-neutral-0">
      {languages.length > 1 ? (
        <div className="bg-ink-800">
          <div className="mx-auto flex w-full max-w-6xl justify-end px-4 py-1 sm:px-6">
            <LanguageSwitcher
              label={tHeader("languageNav")}
              links={languages}
              tone="dark"
            />
          </div>
        </div>
      ) : null}
      <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
        <Link
          href="/"
          aria-label={tHeader("homeLabel")}
          className="inline-flex shrink-0 rounded-lg"
        >
          <LogoPlate />
        </Link>
        <nav aria-label={t("label")} className="ml-4 hidden lg:block">
          <ul className="flex items-center gap-1">
            {LINKS.map((l) => (
              <li key={l.key}>
                <Link
                  href={l.href}
                  aria-current={current(l.href) ? "page" : undefined}
                  className={`${link} ${current(l.href) ? "underline decoration-orange-500 decoration-2 underline-offset-8" : ""}`}
                >
                  {t(l.key)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Link href="/account" className={`${linkBase} hidden lg:inline-flex`}>
            {t("signIn")}
          </Link>
          <Link
            href="/register"
            className={`${ctaBase} hidden whitespace-nowrap sm:inline-flex`}
          >
            {t("cta")}
          </Link>
          <MobileMenu
            openLabel={tHeader("menu")}
            closeLabel={tHeader("closeMenu")}
          >
            <nav
              aria-label={tHeader("menu")}
              className="mx-auto w-full max-w-6xl px-4 py-4 sm:px-6"
            >
              <ul className="flex flex-col gap-1">
                {LINKS.map((l) => (
                  <li key={l.key}>
                    <Link
                      href={l.href}
                      aria-current={current(l.href) ? "page" : undefined}
                      className="flex min-h-12 items-center rounded-xl px-3 text-lg font-semibold text-neutral-0 hover:bg-ink-800 aria-[current=page]:text-orange-500"
                    >
                      {t(l.key)}
                    </Link>
                  </li>
                ))}
                <li>
                  <Link
                    href="/account"
                    className="flex min-h-12 items-center rounded-xl px-3 text-lg font-semibold text-neutral-0 hover:bg-ink-800"
                  >
                    {t("signIn")}
                  </Link>
                </li>
              </ul>
              <Link
                href="/register"
                className={`${cta} mt-4 w-full justify-center text-lg`}
              >
                {t("cta")}
              </Link>
            </nav>
          </MobileMenu>
        </div>
      </div>
    </header>
  );
}
