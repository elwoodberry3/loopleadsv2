"use client";

import { track } from "@/components/landing/analytics";
import type { Locale } from "@/contracts/locale";

type LanguageLink = {
  locale: Locale;
  label: string;
  href: string;
  current: boolean;
};

/**
 * Plain links (work without JavaScript). Each language name is shown in that language and
 * marked with `lang`, so screen readers pronounce it correctly.
 */
export function LanguageSwitcher({
  label,
  links,
  tone = "light",
}: {
  label: string;
  links: LanguageLink[];
  /** "dark" for the public site's ink header (LL-CR-2026-1225-001). */
  tone?: "light" | "dark";
}) {
  const dark = tone === "dark";
  return (
    <nav aria-label={label}>
      <ul
        className={`flex items-center gap-1 rounded-full border p-1 ${
          dark ? "border-ink-700 bg-ink-800" : "border-neutral-200 bg-neutral-0"
        }`}
      >
        {links.map((l) => (
          <li key={l.locale}>
            <a
              href={l.href}
              hrefLang={l.locale}
              lang={l.locale}
              aria-current={l.current ? "true" : undefined}
              onClick={() => {
                if (!l.current)
                  track({ event: "language_selected", locale: l.locale });
              }}
              className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-4 text-sm font-semibold ${
                l.current
                  ? dark
                    ? "bg-neutral-0 text-ink-900"
                    : "bg-navy-900 text-neutral-0"
                  : dark
                    ? "text-neutral-0 hover:bg-ink-700"
                    : "text-navy-900 hover:bg-neutral-100"
              }`}
            >
              {l.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
