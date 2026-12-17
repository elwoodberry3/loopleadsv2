import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import {
  Bullets,
  listItems,
  DraftNotice,
  PageIntro,
  Section,
  SitePage,
} from "@/components/site/site-page";
import { buttonClass } from "@/components/ui/button";
import type { Locale } from "@/contracts/locale";
import { Link } from "@/i18n/navigation";

/**
 * A website page made of copy only (S7): title, intro, then sections of a paragraph and/or
 * a bullet list, all from `messages.site.<namespace>`. Section copy lives at
 * `sections.<id>.title`, `.body` (optional) and `.items` (optional string list).
 */
export async function ContentPage({
  locale,
  path,
  locales,
  namespace,
  sections,
  draft = false,
  cta,
  before,
  after,
}: {
  locale: Locale;
  path: string;
  locales: readonly Locale[];
  namespace: string;
  sections: readonly string[];
  /** Legal copy not yet approved by counsel: shows the draft notice. */
  draft?: boolean;
  cta?: { label: string; href: string };
  before?: ReactNode;
  after?: ReactNode;
}) {
  const [t, tSite] = await Promise.all([
    getTranslations({ locale, namespace: `site.${namespace}` }),
    getTranslations({ locale, namespace: "site" }),
  ]);
  return (
    <SitePage locale={locale} path={path} locales={locales} narrow={draft}>
      <PageIntro
        eyebrow={t.has("eyebrow") ? t("eyebrow") : undefined}
        title={t("title")}
        intro={t.has("intro") ? t("intro") : undefined}
      />
      {draft ? <DraftNotice>{tSite("legalDraft")}</DraftNotice> : null}
      {cta ? (
        <Link href={cta.href} className={`${buttonClass("primary")} mt-6`}>
          {cta.label}
        </Link>
      ) : null}
      {before}
      {sections.map((id) => (
        <Section
          key={id}
          id={id}
          title={t(`sections.${id}.title`)}
          intro={
            t.has(`sections.${id}.body`) ? t(`sections.${id}.body`) : undefined
          }
        >
          {t.has(`sections.${id}.items`) ? (
            <Bullets items={listItems(t.raw(`sections.${id}.items`))} />
          ) : null}
        </Section>
      ))}
      {after}
    </SitePage>
  );
}
