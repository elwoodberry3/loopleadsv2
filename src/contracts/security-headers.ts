/**
 * Browser security headers for every response (S8 security pass). The content security
 * policy allows this site, Google Tag Manager/Analytics (landing attribution, ADR-0006),
 * images over https, form submissions that end at Stripe Checkout, and Vercel's preview
 * toolbar (vercel.live; it only loads on preview deployments). 'unsafe-inline'
 * stays for scripts because statically rendered pages can't carry a per-request nonce.
 */
const csp = (dev: boolean) =>
  [
    "default-src 'self'",
    // `next dev` needs eval and its websocket for hot reload; production never gets them.
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""} https://www.googletagmanager.com https://vercel.live`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "media-src 'self' https:",
    `connect-src 'self'${dev ? " ws:" : ""} https://www.google-analytics.com https://*.google-analytics.com https://www.googletagmanager.com https://vercel.live wss://ws-us3.pusher.com`,
    "frame-src https://www.googletagmanager.com https://vercel.live",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self' https://checkout.stripe.com",
    "object-src 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");

export const securityHeaders = (dev: boolean) => [
  { key: "Content-Security-Policy", value: csp(dev) },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains",
  },
];
