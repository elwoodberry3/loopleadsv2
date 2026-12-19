/**
 * Public website pages (S7, change request §6.1). One list for the proxy (campaign data is
 * recorded on whichever page a visitor first arrives at), the header, footer and sitemap.
 */
export const SITE_PAGES = [
  "/",
  "/product",
  "/product/free-report",
  "/product/full-report",
  "/pricing",
  "/enterprise",
  "/about",
  "/media-kit",
  "/contact",
  "/legal",
  "/legal/terms",
  "/legal/refunds",
  "/legal/acceptable-use",
  "/privacy",
] as const;
export type SitePage = (typeof SITE_PAGES)[number];

/** Pages with the free-report email form: they also get the bot-timing cookie. */
export const FORM_PAGES = ["/free-report", "/register"] as const;
