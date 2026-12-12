import { createTranslator } from "next-intl";
import en from "@/content/messages/en.json";
import es from "@/content/messages/es.json";
import { renderSimpleEmail } from "@/domain/email/render";

const MESSAGES = { en, es } as const;

/** Welcome email after the first sign-in (FR-AUTH-008). Links to the account page. */
export function welcomeEmail(locale: "en" | "es", origin: string) {
  const t = createTranslator({
    locale,
    messages: MESSAGES[locale],
    namespace: "email.welcome",
  });
  const path = locale === "en" ? "/account" : `/${locale}/account`;
  const { html, text } = renderSimpleEmail({
    lang: locale,
    heading: t("heading"),
    paragraphs: [t("body1"), t("body2")],
    button: { label: t("button"), url: `${origin}${path}` },
    footer: t("footer"),
  });
  return { subject: t("subject"), html, text };
}
