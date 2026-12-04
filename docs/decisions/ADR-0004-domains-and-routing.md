# ADR-0004: Domains, campaign hosts and routing

Date: 2026-12-03. Status: **APPROVED** (owner, 2026-12-03; LL-CR-2026-001 Phase 0). Resolves DEC-001 and
DEC-002. Requirements: APP-001…APP-010, SEC-012, QR-001.

## Context

LL-CR-001 adds campaign properties (`qr.loopleads.app`, `alpha.loopleads.app`, future
hosts) next to the public app and a protected dashboard. Acquisition context and language
must survive moving between hosts; identity and entitlements must not. Today there is one
Next.js app with a proxy that matches only `/`, and every cookie is host-only.

## Decision (proposed)

1. **One deployment** serves every host (DEC-002). Campaign hosts are extra Vercel
   domains on the same project. No duplicated business logic (APP-003).
2. **Campaign hosts are redirectors, not apps.** `src/proxy.ts` gains a host branch: on a
   campaign host, `/{code}` is looked up in the campaign registry (ADR-0006); a hit records
   the touch (attribution + approximate geo) and returns 302 to the apex landing variant;
   a miss is 404. Redirect targets come only from registry rows, never from the request
   (APP-008). The apex also serves `/q/{code}` so a QR code can point at the main domain.
3. **Cookies:** attribution and locale cookies move to `Domain=.loopleads.app` (they hold
   no personal data). The intake session cookie stays **host-only** on the apex. Campaign
   hosts never render forms or set sessions, so no identity crosses hosts (SEC-012).
4. **Protected namespace** (DEC-001): `/app/*` for customers, `/ops/*` for staff. Every
   page and action checks session + membership + entitlement on the server (APP-006);
   navigation only hides what the server would refuse anyway (APP-007).
5. **Indexing** (APP-009): `/` and `/es` indexable with canonical + hreflang; funnel-internal
   pages, `/app/*`, `/ops/*`, `/q/*` and campaign hosts are `noindex`. Campaign variants
   canonicalise to the apex landing.
6. **Previews:** `*.vercel.app` cannot carry subdomains, so non-production also accepts
   `/c/{host}/{code}` to emulate a campaign host. Disabled in production.
7. **Flag:** campaign routing is off unless `FUNNEL_ENABLED` (same preview-only rule) and a
   new `CAMPAIGN_HOSTS_ENABLED`.

## Why `/q/` and not `/r/`

The QR source document uses `loopleads.com/r/{zone}`. `/r/{token}` is already planned for
24-hour report links (Slice D). Sharing a prefix would make a guessed QR code look like a
report link. The domain is `loopleads.app`, not `.com`.

## Consequences

- One codebase and one set of tests; adding a campaign is a registry row plus a Vercel
  domain (APP-010).
- A campaign host costs one redirect hop (≈ one round trip) before the landing renders.
  Acceptable for QR traffic; revisit if LCP budget (§18) is at risk.
- Parent-domain cookies are readable by every subdomain we host. We only ever host our
  own code there; never delegate a subdomain to a third party.

## Alternatives considered

- Separate deployment per campaign: duplicates logic, conflicts with APP-003.
- Campaign hosts rendering their own landing (rewrite instead of redirect): needs sessions
  on several hosts and cross-host identity, which is what SEC-012 warns about.
