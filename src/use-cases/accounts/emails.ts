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

/** "Your report is ready": links to the report page, which asks for sign-in (CR 14.1). */
export function reportReadyEmail(
  locale: "en" | "es",
  origin: string,
  reportRequestId: string,
  businessName: string,
) {
  return reportEmail(
    "reportReady",
    locale,
    origin,
    reportRequestId,
    businessName,
  );
}

/**
 * Report emails (free ready; paid started, ready, refunded). Each links to the report page,
 * which asks for sign-in and checks ownership; none carries the report itself.
 */
export function reportEmail(
  kind: "reportReady" | "deepStarted" | "deepReady" | "deepRefunded",
  locale: "en" | "es",
  origin: string,
  reportRequestId: string,
  businessName: string,
) {
  const t = createTranslator({
    locale,
    messages: MESSAGES[locale],
    namespace: `email.${kind}`,
  });
  const path = `${locale === "en" ? "" : `/${locale}`}/account/reports/${reportRequestId}`;
  const { html, text } = renderSimpleEmail({
    lang: locale,
    heading: t("heading", { business: businessName }),
    paragraphs: [t("body1"), t("body2")],
    button: { label: t("button"), url: `${origin}${path}` },
    footer: t("footer"),
  });
  return { subject: t("subject", { business: businessName }), html, text };
}
