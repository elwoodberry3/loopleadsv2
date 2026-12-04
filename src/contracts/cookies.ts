/** First-party cookie names. Values are signed or opaque; none contain personal data. */
export const COOKIES = {
  /** Signed first-touch campaign attribution (set once, kept 90 days). */
  attributionFirst: "ll_attr_first",
  /** Signed most-recent campaign attribution. */
  attributionLast: "ll_attr_last",
  /** Signed time the landing form was served (bot timing check). */
  formIssuedAt: "ll_ft",
  /** Opaque intake session token; only its SHA-256 is stored. */
  session: "ll_session",
} as const;

export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
export const ATTRIBUTION_MAX_AGE_SECONDS = 90 * 24 * 60 * 60;
