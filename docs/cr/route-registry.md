# Route and domain registry

Status: **PROPOSED** (ADR-0004). Existing routes are marked "exists"; everything else is a
proposal. DEC-001 and DEC-002 decide the final names.

## Hosts

| Host | Role | Behaviour | Status |
| --- | --- | --- | --- |
| `loopleads.app` | Public + protected application | Serves every page | Production shows minimal page until the Phase 2b gate |
| `www.loopleads.app` | Alias | 308 to apex | Proposed |
| `qr.loopleads.app` | Acquisition host | `/{code}` resolves a registry code, records the touch, 302 to the apex landing (or campaign variant). Anything else → 404. | Proposed (F3) |
| `alpha.loopleads.app` | Campaign host | Same as `qr.`, with its own default campaign | Proposed (F3) |
| Future campaign hosts | Campaign | Added as a registry row + Vercel domain; no code change | Proposed |
| `*.vercel.app` previews | Preview | Campaign hosts are emulated by `/c/{host}/...` (preview only) | Proposed |

Rules:

- Campaign hosts never render forms or hold sessions. All forms post to the apex host, so
  the intake cookie stays host-only (SEC-012).
- Attribution and locale cookies are set on `.loopleads.app` so they survive the hop
  (APP-004). They hold no personal data.
- Redirect targets come only from the registry (APP-008). An unknown code is a 404, never
  a redirect.

## Routes (apex)

| Path | Access | Indexing | Status |
| --- | --- | --- | --- |
| `/` | Public | index; canonical; hreflang en/es | exists (landing when `FUNNEL_ENABLED`) |
| `/es` | Public | index; hreflang | Proposed (F1) |
| `/q/{code}` | Public | noindex (redirect) | Proposed (F3); apex alias of `qr.` |
| `/check` (and `/es/check`) | Intake cookie | noindex | exists (stub) |
| `/check/status` | Intake cookie | noindex | Planned (Slice C) |
| `/results` | Intake cookie | noindex | Planned (Slice C) |
| `/r/{token}` | 24-hour token | noindex | Planned (Slice D) |
| `/privacy` (and `/es/privacy`) | Public | index | exists (DRAFT) |
| `/api/cron/outbox` | Bearer `CRON_SECRET` | n/a | exists |
| `/api/stripe/webhook` | Stripe signature | n/a | Planned (Slice E) |
| `/app` | Authenticated | noindex | Proposed protected namespace (DEC-001) |
| `/app/reports`, `/app/reports/{id}` | Authenticated + entitlement | noindex | Proposed |
| `/app/competitors`, `/app/actions`, `/app/proof`, `/app/service`, `/app/support`, `/app/account` | Authenticated + entitlement | noindex | Proposed (dashboard/monthly phases) |
| `/ops/*` | Internal staff role | noindex | Proposed (monthly ops phase) |
| `/dev/report-preview` | Non-production only | noindex | exists |

## Navigation (authenticated, proposed)

- Mobile: bottom tab bar with Overview, Reports, Action Plan, More (sheet with the rest).
- Tablet/desktop: left sidebar, score + status in the header.
- Items render by entitlement; the server still checks every request (APP-006, APP-007).
