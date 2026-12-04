# ADR-0001: Application stack

Date: 2026-11-28. Labels: APPROVED (owner decided), PROPOSED (recommended, not approved),
OPEN (undecided). This record lists the stack as built; it does not decide OPEN items.

| Area | Choice | Status | Notes |
| --- | --- | --- | --- |
| Framework | Next.js 16 (App Router), React 19, TypeScript 6 (strict) | APPROVED (framework); App Router + strict TS PROPOSED | TypeScript 7 waits on typescript-eslint support (<6.1 today). |
| Styling | Tailwind CSS 4, tokens only in `src/styles/tokens.css` | APPROVED | Default palette removed; PROPOSED tokens labelled. |
| Hosting | Vercel | APPROVED | Plan: Hobby (cron at most daily). |
| Database host | Supabase Postgres | APPROVED | See ADR-0002. |
| ORM / migrations | Drizzle ORM + drizzle-kit, postgres.js 3.x | APPROVED (D3, 2026-11-28) | See ADR-0002. |
| Validation | Zod 4 for every external input and provider response | APPROVED | Shared schemas in `src/contracts`. |
| Tests | Vitest (unit, integration), Playwright + axe (e2e) | PROPOSED | |
| Lint / format | ESLint 10 flat config (eslint-config-next), Prettier | PROPOSED | Import boundaries enforced by `import/no-restricted-paths`. |
| Email / CRM / payments | Resend / HubSpot / Stripe | APPROVED | Not integrated yet. |
| Background jobs | Durable workflow service (Inngest recommended) | OPEN (D5) | Blocks Slice C. |
| Auth | Supabase Auth recommended | OPEN (D20) | Blocks Slice E. |
| PDF | @react-pdf/renderer recommended | OPEN (D21) | Blocks Slice D. |
| File storage | Supabase Storage private bucket recommended | OPEN | Blocks Slice D. |

## Consequences

- One deployable Next.js app (modular monolith); layout and import rules in CLAUDE.md.
- Every OPEN row needs an owner decision before the slice it blocks starts.
