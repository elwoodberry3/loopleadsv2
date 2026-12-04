# Lifecycle state model

Status: **PROPOSED**. CR §13 requires separate state dimensions, never one "customer
status". This maps each dimension to the table that owns it.

| Dimension | States | Owner table | Today |
| --- | --- | --- | --- |
| Acquisition | anonymous, identified, attributed, unknown | derived: no lead → anonymous; lead → identified; touch with channel ≠ unknown → attributed | Partial (`lead`, `attribution`) |
| Calculator | not_started, in_progress, completed | `intake_session.status` (enum `intake_status`: `active`/`submitted`/`expired`) plus the saved step; `active` with no step = not_started | Exists; mapping fixed in Slice B |
| Report | requested, queued, processing, ready, failed | `report_request.status` (`pending`/`scanning`/`ready`/`failed`) + `scan_run.status` (`queued`/`running`/`partial`/`complete`/`failed`) | Exists |
| Purchase | pending, paid, failed, refunded | `purchase` (new, Slice E) | — |
| Account | pending, active, suspended, closed | `app_user` + `membership` (status column added in Slice E) | Partial |
| Subscription | pending, active, past_due, cancelled, expired | `subscription` (new, monthly phase); mirrors Stripe | — |
| Service | onboarding, active, blocked, completed, suspended | `service_cycle` (new, monthly phase) | — |
| Engagement | new, activated, engaged, inactive | derived from `app_event` (not stored) | — |
| Retention risk | normal, review_required, intervention_active | `retention_review` (new, later) | — |

## Transition rules (all dimensions)

- Each stored dimension has a pure transition table in `src/domain/<area>/transitions.ts`
  (new) that rejects invalid moves; use cases call it before writing.
- Writes are idempotent on the triggering event id.
- Every transition writes one `state_transition` row (new, F4): dimension, entity id, from,
  to, trigger event id, actor (system/user/staff), at. This is the audit trail for §13.3
  and SEC-006.
- Provider events (Stripe) are reconciled against our rows; Stripe stays authoritative for
  money (§12.8).
