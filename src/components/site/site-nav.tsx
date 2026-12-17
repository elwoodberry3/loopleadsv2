import { getTranslations } from "next-intl/server";
import type { Locale } from "@/contracts/locale";
import { Link } from "@/i18n/navigation";

const LINKS = [
  { key: "product", href: "/product" },
  { key: "pricing", href: "/pricing" },
  { key: "enterprise", href: "/enterprise" },
  { key: "about", href: "/about" },
] as const;

/** Main website navigation (S7). Plain links that wrap on small screens; no menu script. */
export async function SiteNav({
  locale,
  current,
}: {
  locale: Locale;
  current?: string;
}) {
  const t = await getTranslations({ locale, namespace: "site.nav" });
  const link =
    "inline-flex min-h-11 items-center rounded-full px-3 font-semibold text-navy-900 hover:bg-neutral-0";
  return (
    <nav
      aria-label={t("label")}
      className="mx-auto w-full max-w-6xl px-4 sm:px-6"
    >
      <ul className="flex flex-wrap items-center gap-x-1 gap-y-2">
        {LINKS.map((l) => (
          <li key={l.key}>
            <Link
              href={l.href}
              aria-current={current === l.href ? "page" : undefined}
              className={`${link} ${current === l.href ? "underline underline-offset-4" : ""}`}
            >
              {t(l.key)}
            </Link>
          </li>
        ))}
        <li className="ml-auto">
          <Link href="/account" className={link}>
            {t("signIn")}
          </Link>
        </li>
        <li>
          <Link
            href="/register"
            className="inline-flex min-h-11 items-center rounded-full bg-orange-500 px-4 font-semibold text-navy-900 hover:bg-orange-600"
          >
            {t("cta")}
          </Link>
        </li>
      </ul>
    </nav>
  );
}
