import { getTranslations } from "next-intl/server";
import type { Locale } from "@/contracts/locale";
import { SUPPORT_EMAIL } from "@/contracts/support";
import { Link } from "@/i18n/navigation";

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

/** Website footer (S7): every public page, the support address and the company line. */
export async function SiteFooter({ locale }: { locale: Locale }) {
  const t = await getTranslations({ locale, namespace: "site.footer" });
  return (
    <footer className="mt-auto bg-navy-900 text-neutral-0">
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-12 sm:grid-cols-4 sm:px-6">
        <div>
          <p className="font-display text-lg font-bold">LoopLeads</p>
          <p className="mt-2 text-sm text-neutral-200">{t("tagline")}</p>
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="mt-4 inline-block text-sm font-semibold underline underline-offset-4"
          >
            {SUPPORT_EMAIL}
          </a>
        </div>
        {COLUMNS.map((c) => (
          <nav key={c.key} aria-label={t(`${c.key}.title`)}>
            <h2 className="text-sm font-semibold tracking-wide text-ivory-500 uppercase">
              {t(`${c.key}.title`)}
            </h2>
            <ul className="mt-3 flex flex-col gap-1">
              {c.links.map(([key, href]) => (
                <li key={key}>
                  <Link
                    href={href}
                    className="inline-flex min-h-11 items-center text-neutral-0 underline-offset-4 hover:underline"
                  >
                    {t(`${c.key}.${key}`)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <p className="mx-auto w-full max-w-6xl px-4 pb-8 text-sm text-neutral-200 sm:px-6">
        {t("copyright")}
      </p>
    </footer>
  );
}
