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
  /** Supabase access token for a signed-in customer (httpOnly). */
  authAccess: "ll_at",
  /** Supabase refresh token (httpOnly). */
  authRefresh: "ll_rt",
  /** Signed, short-lived pending sign-in (email awaiting its code). */
  signIn: "ll_signin",
} as const;

export const AUTH_REFRESH_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
export const SIGN_IN_PENDING_MAX_AGE_SECONDS = 15 * 60;

export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
export const ATTRIBUTION_MAX_AGE_SECONDS = 90 * 24 * 60 * 60;
