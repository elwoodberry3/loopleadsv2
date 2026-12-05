# HubSpot integration

Status: built against a mock in funnel Slice A. Needs a HubSpot **test portal** (never the
live portal) before it is exercised for real.

## What it does

On every landing-form submit, one `hubspot.contact.upsert` event is written to the
`app.integration_event` outbox in the same transaction as the lead. It is delivered:

1. right after the response (`after()` in `src/app/actions/submit-lead.ts`), and
2. by the cron sweep `GET /api/cron/outbox` (`vercel.json`, daily at 06:00 UTC on the
   Hobby plan; Pro allows a tighter schedule).

Failures retry with backoff (1m, 5m, 15m, 1h, 3h, 6h, 12h) and stop after 8 attempts
(`status = dead`). The visitor never waits on HubSpot. The outbox payload holds ids only;
the email is read from `app.lead` at send time.

API: `POST /crm/v3/objects/contacts/batch/upsert` with `idProperty: "email"` (create or
update by email, so a repeat visitor never creates a duplicate contact).

## Setup (owner)

1. In the HubSpot **test portal**, create a Service Key (see HubSpot's developer documentation
   for where keys are managed in your portal) with scope
   `crm.objects.contacts.write`. Put it in Vercel (Preview) as `HUBSPOT_ACCESS_TOKEN`.
   Never commit it or paste it into chat.
2. Create these contact properties (Settings → Properties → Contact), group "LoopLeads":

   | Internal name | Type | Notes |
   | --- | --- | --- |
   | `ll_lead_id` | Single-line text | Our lead id |
   | `ll_category` | Single-line text | Category slug, e.g. `hvac` |
   | `ll_locale` | Dropdown select (`en`, `es`) | Language of the latest form post (ADR-0005) |
   | `ll_first_utm_source` | Single-line text | First touch only |
   | `ll_first_utm_medium` | Single-line text | First touch only |
   | `ll_first_utm_campaign` | Single-line text | First touch only |
   | `ll_gclid_present` | Single checkbox (true/false) | Whether a Google Ads click id was present; never the id itself |
   | `ll_marketing_consent` | Single checkbox (true/false) | Sent only on an explicit opt-in |
   | `ll_marketing_consent_at` | Date and time picker | Time of that opt-in. The app sends a full ISO timestamp; a date-only "Date picker" property rejects it |
   | `ll_business_name` | Single-line text | From the calculator (Slice B), sent after the report request is created |
   | `ll_city` | Single-line text | Business city from the calculator |
   | `ll_state` | Single-line text | Two-letter state code, e.g. `TX` |

3. Set `CRON_SECRET` (32+ random characters) in Vercel. Vercel Cron sends it as
   `Authorization: Bearer <CRON_SECRET>`.

## Deliberate choices

- **`lifecyclestage` is not set by the app.** HubSpot only allows forward moves, so a write
  can fail for an existing customer. Use a HubSpot workflow ("when `ll_lead_id` is known,
  set lifecycle stage to Lead") instead.
- **Marketing consent is only ever sent as `true`.** An unticked box on a later visit is not
  a withdrawal and must not overwrite an earlier opt-in. Every answer is kept in
  `app.consent`. Subscription status in HubSpot is managed by HubSpot's own tools.
- **Business name, city and state** go to HubSpot once the calculator is submitted (owner
  decision 2026-12-05), as a separate `hubspot.contact.business` outbox event. The payload
  holds ids only; the values are read from the database at send time. **No report links or
  scores go to HubSpot.**
- Batch upsert's response shape is not fully documented, so it is parsed leniently (Zod).
