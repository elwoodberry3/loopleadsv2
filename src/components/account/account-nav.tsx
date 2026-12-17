import { getTranslations } from "next-intl/server";
import type { Locale } from "@/contracts/locale";
import { Link } from "@/i18n/navigation";

const ITEMS = [
  { key: "overview", href: "/account" },
  { key: "reports", href: "/account/reports" },
  { key: "settings", href: "/account/settings" },
] as const;

/** The signed-in app's sections (S6). Plain links, so it works without JavaScript. */
export async function AccountNav({
  locale,
  current,
}: {
  locale: Locale;
  current: (typeof ITEMS)[number]["key"] | null;
}) {
  const t = await getTranslations({ locale, namespace: "account.nav" });
  return (
    <nav aria-label={t("label")} className="mt-2 mb-6">
      <ul className="flex flex-wrap gap-2">
        {ITEMS.map((i) => (
          <li key={i.key}>
            <Link
              href={i.href}
              aria-current={current === i.key ? "page" : undefined}
              className={`inline-flex min-h-11 items-center rounded-full px-4 font-semibold ${
                current === i.key
                  ? "bg-navy-900 text-neutral-0"
                  : "border border-neutral-200 bg-neutral-0 text-navy-900 hover:border-slate-500"
              }`}
            >
              {t(i.key)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
