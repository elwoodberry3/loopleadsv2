/**
 * Product names and funnel copy in one place.
 *
 * FREE_PRODUCT_NAME: D1 is OPEN. "Free Local Visibility Report" is a placeholder.
 * Consent and privacy wording: DRAFT — owner/legal to approve before any production use.
 * Copy rules (CLAUDE.md): no guarantees of rankings, leads or AI recommendations; no
 * "instant" or "exactly what customers see" claims.
 */
export const FREE_PRODUCT_NAME = "Free Local Visibility Report";

export const LANDING_COPY = {
  eyebrow: FREE_PRODUCT_NAME,
  headline:
    "See how your business shows up when local customers ask Google and AI assistants.",
  subhead:
    "Tell us where to send it. We check how often your business is named for your service in your area, who is named instead, and which gaps look worth fixing first.",
  videoTitle: "How the Local Visibility Report works",
  formTitle: `Get your ${FREE_PRODUCT_NAME}`,
  submitLabel: "Request my free report",
  whatYouGet: [
    {
      title: "Where you appear",
      body: "How often your business is named when we ask the questions local customers ask.",
    },
    {
      title: "Who appears instead",
      body: "How you compare with the businesses named most often in your area.",
    },
    {
      title: "Gaps to look at",
      body: "The signals where you trail the leaders, so you know where to start.",
    },
  ],
  howItWorks: [
    "Enter your email and, if you like, your type of business.",
    "Tell us your business name and service area on the next screen.",
    "We run the check and email you a link to your report.",
  ],
  finePrint:
    "Results reflect what we observe when we run the check. AI answers change often, and we cannot guarantee rankings, leads or recommendations.",
} as const;

/** Consent text. Bump the version whenever the wording changes; it is stored with each consent row. */
export const CONSENT_COPY = {
  version: "draft-2026-11-28",
  transactional:
    "We'll use this email to send your report and messages about it.",
  marketing:
    "Also send me occasional tips and product news from LoopLeads. Optional; unsubscribe anytime.",
} as const;

/** Privacy notice. DRAFT — owner/legal to approve before any production use. */
export const PRIVACY_COPY = {
  status: "Draft — not yet approved",
  sections: [
    {
      title: "What we collect",
      body: "The email address you enter, the type of business you choose (optional), whether you asked for marketing email, and the advertising campaign that brought you here (for example utm_source, or whether a Google Ads click id was present).",
    },
    {
      title: "Why",
      body: "To prepare and send the report you asked for, to reply to you about it, and to understand which campaigns work. Marketing email is sent only if you tick the box.",
    },
    {
      title: "Who we share it with",
      body: "Our CRM provider (HubSpot) receives your email and the details above so we can follow up about your report. We do not sell your information.",
    },
    {
      title: "How long we keep it",
      body: "Retention periods are being finalised. You can ask us to delete your information at any time.",
    },
  ],
} as const;
