/**
 * Database schema (Drizzle). Source of truth for table shapes; drizzle-kit generates
 * db/migrations/*_init.sql from this file. Roles, RLS policies, functions and triggers
 * live in the hand-written security migration (see ADR-0002).
 *
 * Everything lives in the `app` schema, which the Supabase Data API does not expose.
 * Every customer-owned table carries organization_id, and child rows reference their
 * parent through a composite (organization_id, id) foreign key so a row can never
 * point at another tenant's data.
 */
import {
  boolean,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgSchema,
  type PgColumn,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { LOCALES } from "@/contracts/locale";

export const app = pgSchema("app");

// Enums
export const orgKind = app.enum("org_kind", ["prospect", "customer"]);
/** Customer language (ADR-0005). Adding a language is an additive ALTER TYPE ... ADD VALUE. */
export const locale = app.enum("locale", LOCALES);
export const membershipRole = app.enum("membership_role", ["owner", "member"]);
export const attributionTouch = app.enum("attribution_touch", [
  "first",
  "last",
]);
export const consentPurpose = app.enum("consent_purpose", [
  "marketing_email",
  "transactional_report",
]);
export const intakeStatus = app.enum("intake_status", [
  "active",
  "submitted",
  "expired",
]);
export const categorySource = app.enum("category_source", ["interim", "gbp"]);
export const reportRequestStatus = app.enum("report_request_status", [
  "pending",
  "scanning",
  "ready",
  "failed",
]);
export const dataMode = app.enum("data_mode", ["fixture", "live"]);
export const scanRunStatus = app.enum("scan_run_status", [
  "queued",
  "running",
  "partial",
  "complete",
  "failed",
]);
/** Baseline = free report after the calculator; deep = paid report after payment (ADR-0009). */
export const scanKind = app.enum("scan_kind", ["baseline", "deep"]);
/** One AI answer of a deep scan (S4): planned, answered, failed, or skipped at the ceiling. */
export const scanAnswerStatus = app.enum("scan_answer_status", [
  "pending",
  "ok",
  "failed",
  "skipped",
]);
/** Paid deep report purchase. Only a verified Stripe webhook moves it past pending. */
export const purchaseStatus = app.enum("purchase_status", [
  "pending",
  "paid",
  "failed",
  "refunded",
]);
export const deliveryChannel = app.enum("delivery_channel", ["email"]);
export const deliveryKind = app.enum("delivery_kind", [
  "free_report",
  "premium_report",
]);
export const deliveryStatus = app.enum("delivery_status", [
  "queued",
  "sent",
  "failed",
]);
/** A stored file made from a report snapshot (ADR-0010). Only "stored" can be downloaded. */
export const reportFileStatus = app.enum("report_file_status", [
  "queued",
  "rendering",
  "stored",
  "failed",
]);
export const reportFileKind = app.enum("report_file_kind", ["pdf"]);
/** Other listing sites the customer tells us about (S6); never checked by us. */
export const listingSite = app.enum("listing_site", [
  "bing",
  "apple",
  "facebook",
  "bbb",
  "angi",
]);
export const listingStatus = app.enum("listing_status", [
  "listed",
  "not_listed",
  "unsure",
]);
export const outboxStatus = app.enum("outbox_status", [
  "pending",
  "processing",
  "done",
  "dead",
]);

// Column helpers
const id = () => uuid("id").primaryKey().defaultRandom();
const orgId = () => uuid("organization_id").notNull();
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const organization = app.table("organization", {
  id: id(),
  kind: orgKind("kind").notNull().default("prospect"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Composite FK (organization_id, parent_id) to a parent row in the same organization. */
function sameOrg(
  name: string,
  columns: [PgColumn, PgColumn],
  foreignColumns: [PgColumn, PgColumn],
) {
  return foreignKey({ name, columns, foreignColumns });
}

export const appUser = app.table("app_user", {
  id: id(),
  authSubject: text("auth_subject").unique(),
  email: text("email").notNull(),
  emailNormalized: text("email_normalized").notNull().unique(),
  /** Language of account emails: the latest sign-in's, unless chosen in Settings (S6). */
  locale: locale("locale").notNull().default("en"),
  /** Set when the customer chose the email language in Settings; sign-in then keeps it. */
  localeChosenAt: timestamp("locale_chosen_at", { withTimezone: true }),
  lastSignInAt: timestamp("last_sign_in_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const membership = app.table(
  "membership",
  {
    id: id(),
    organizationId: orgId().references(() => organization.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => appUser.id),
    role: membershipRole("role").notNull().default("owner"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique("membership_org_user_key").on(t.organizationId, t.userId)],
);

export const lead = app.table(
  "lead",
  {
    id: id(),
    organizationId: orgId()
      .unique()
      .references(() => organization.id),
    email: text("email").notNull(),
    emailNormalized: text("email_normalized").notNull().unique(),
    /** Language of the most recent form post; later email uses it. */
    locale: locale("locale").notNull().default("en"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique("lead_org_id_key").on(t.organizationId, t.id)],
);

export const attribution = app.table(
  "attribution",
  {
    id: id(),
    organizationId: orgId(),
    leadId: uuid("lead_id").notNull(),
    touch: attributionTouch("touch").notNull(),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmTerm: text("utm_term"),
    utmContent: text("utm_content"),
    gclid: text("gclid"),
    gbraid: text("gbraid"),
    wbraid: text("wbraid"),
    fbclid: text("fbclid"),
    landingPath: text("landing_path"),
    referrerHost: text("referrer_host"),
    capturedAt: timestamp("captured_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    sameOrg(
      "attribution_lead_fk",
      [t.organizationId, t.leadId],
      [lead.organizationId, lead.id],
    ),
    index("attribution_lead_idx").on(t.leadId),
  ],
);

/** Append-only (enforced by trigger and grants). */
export const consent = app.table(
  "consent",
  {
    id: id(),
    organizationId: orgId(),
    leadId: uuid("lead_id").notNull(),
    purpose: consentPurpose("purpose").notNull(),
    granted: boolean("granted").notNull(),
    textVersion: text("text_version").notNull(),
    source: text("source").notNull(),
    capturedAt: timestamp("captured_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    sameOrg(
      "consent_lead_fk",
      [t.organizationId, t.leadId],
      [lead.organizationId, lead.id],
    ),
    index("consent_lead_purpose_idx").on(t.leadId, t.purpose, t.capturedAt),
  ],
);

export const intakeSession = app.table(
  "intake_session",
  {
    id: id(),
    organizationId: orgId(),
    leadId: uuid("lead_id").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    status: intakeStatus("status").notNull().default("active"),
    step: text("step").notNull().default("business"),
    data: jsonb("data").notNull().default({}),
    /** Where this report was started (S7, FR-ACQ-001): see ACQUISITION_CHANNELS. */
    channel: text("channel").notNull().default("campaign_landing"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    sameOrg(
      "intake_session_lead_fk",
      [t.organizationId, t.leadId],
      [lead.organizationId, lead.id],
    ),
  ],
);

/** Global reference data (no organization). */
export const category = app.table("category", {
  id: id(),
  slug: text("slug").notNull().unique(),
  label: text("label").notNull(),
  source: categorySource("source").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const business = app.table(
  "business",
  {
    id: id(),
    organizationId: orgId().references(() => organization.id),
    name: text("name").notNull(),
    website: text("website"),
    categoryId: uuid("category_id").references(() => category.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique("business_org_id_key").on(t.organizationId, t.id)],
);

export const location = app.table(
  "location",
  {
    id: id(),
    organizationId: orgId(),
    businessId: uuid("business_id").notNull(),
    streetAddress: text("street_address"),
    city: text("city").notNull(),
    region: text("region").notNull(),
    postalCode: text("postal_code").notNull(),
    country: text("country").notNull().default("US"),
    serviceArea: jsonb("service_area").notNull().default([]),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("location_org_id_key").on(t.organizationId, t.id),
    sameOrg(
      "location_business_fk",
      [t.organizationId, t.businessId],
      [business.organizationId, business.id],
    ),
  ],
);

export const reportTarget = app.table(
  "report_target",
  {
    id: id(),
    organizationId: orgId(),
    businessId: uuid("business_id").notNull(),
    locationId: uuid("location_id").notNull(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => category.id),
    createdAt: createdAt(),
  },
  (t) => [
    unique("report_target_org_id_key").on(t.organizationId, t.id),
    sameOrg(
      "report_target_business_fk",
      [t.organizationId, t.businessId],
      [business.organizationId, business.id],
    ),
    sameOrg(
      "report_target_location_fk",
      [t.organizationId, t.locationId],
      [location.organizationId, location.id],
    ),
  ],
);

export const reportRequest = app.table(
  "report_request",
  {
    id: id(),
    organizationId: orgId(),
    reportTargetId: uuid("report_target_id").notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    status: reportRequestStatus("status").notNull().default("pending"),
    /** Keyed hash of the normalized business name + ZIP, for the monthly free limit. */
    businessKey: text("business_key"),
    /** Where the report was started (S7, FR-ACQ-001); never used for access (FR-ACQ-004). */
    acquisitionChannel: text("acquisition_channel"),
    /** The lead's first and last campaign touch when the report was requested (FR-ACQ-003). */
    acquisition: jsonb("acquisition"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("report_request_org_id_key").on(t.organizationId, t.id),
    index("report_request_business_key_idx").on(t.businessKey, t.createdAt),
    sameOrg(
      "report_request_target_fk",
      [t.organizationId, t.reportTargetId],
      [reportTarget.organizationId, reportTarget.id],
    ),
  ],
);

export const scanRun = app.table(
  "scan_run",
  {
    id: id(),
    organizationId: orgId(),
    reportRequestId: uuid("report_request_id").notNull(),
    provider: text("provider").notNull(),
    dataMode: dataMode("data_mode").notNull(),
    kind: scanKind("kind").notNull().default("baseline"),
    status: scanRunStatus("status").notNull().default("queued"),
    /** Job queue (ADR-0009): claims taken, and the lease of the current claim. */
    attempts: integer("attempts").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    currentStep: text("current_step"),
    steps: jsonb("steps").notNull().default([]),
    /** ESTIMATED provider spend so far (USD) and the ceiling (D11). A deep run starts only once a ceiling is set. */
    costUsd: numeric("cost_usd", { precision: 10, scale: 4, mode: "number" })
      .notNull()
      .default(0),
    budgetUsd: numeric("budget_usd", {
      precision: 6,
      scale: 2,
      mode: "number",
    }),
    /** The deep scan's fixed plan (questions, competitors, rerun checklist), so a retry asks the same questions. */
    plan: jsonb("plan"),
    errorCode: text("error_code"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("scan_run_due_idx").on(t.status, t.lockedUntil),
    unique("scan_run_org_id_key").on(t.organizationId, t.id),
    sameOrg(
      "scan_run_request_fk",
      [t.organizationId, t.reportRequestId],
      [reportRequest.organizationId, reportRequest.id],
    ),
  ],
);

/**
 * The answers of a deep scan, one row per question, assistant and run (S4). Rows are planned
 * up front and filled in short claims. The answer text itself is not kept: only whether the
 * business was named, which Google-listed businesses were named, cited sources and cost.
 */
export const scanAnswer = app.table(
  "scan_answer",
  {
    id: id(),
    organizationId: orgId(),
    scanRunId: uuid("scan_run_id").notNull(),
    questionId: text("question_id").notNull(),
    style: text("style").notNull(),
    question: text("question").notNull(),
    surface: text("surface").notNull(),
    run: integer("run").notNull(),
    status: scanAnswerStatus("status").notNull().default("pending"),
    namedSelf: boolean("named_self"),
    /** Place ids of candidate businesses the answer named. */
    named: jsonb("named").notNull().default([]),
    citations: jsonb("citations").notNull().default([]),
    model: text("model"),
    ms: integer("ms"),
    costUsd: numeric("cost_usd", { precision: 10, scale: 4, mode: "number" }),
    errorCode: text("error_code"),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("scan_answer_slot_key").on(
      t.scanRunId,
      t.questionId,
      t.surface,
      t.run,
    ),
    unique("scan_answer_org_id_key").on(t.organizationId, t.id),
    index("scan_answer_run_status_idx").on(t.scanRunId, t.status),
    sameOrg(
      "scan_answer_run_fk",
      [t.organizationId, t.scanRunId],
      [scanRun.organizationId, scanRun.id],
    ),
  ],
);

/** Immutable once written (trigger rejects UPDATE and DELETE). */
export const reportSnapshot = app.table(
  "report_snapshot",
  {
    id: id(),
    organizationId: orgId(),
    reportRequestId: uuid("report_request_id").notNull(),
    scanRunId: uuid("scan_run_id").notNull().unique(),
    schemaVersion: integer("schema_version").notNull(),
    dataMode: dataMode("data_mode").notNull(),
    payload: jsonb("payload").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("report_snapshot_org_id_key").on(t.organizationId, t.id),
    sameOrg(
      "report_snapshot_request_fk",
      [t.organizationId, t.reportRequestId],
      [reportRequest.organizationId, reportRequest.id],
    ),
    sameOrg(
      "report_snapshot_scan_run_fk",
      [t.organizationId, t.scanRunId],
      [scanRun.organizationId, scanRun.id],
    ),
  ],
);

/**
 * Files made from an immutable snapshot (S3: the report PDF). The row doubles as the job
 * queue (lease + attempts, like scan_run). The file lives in private storage; the path
 * holds ids only.
 */
export const reportFile = app.table(
  "report_file",
  {
    id: id(),
    organizationId: orgId(),
    reportRequestId: uuid("report_request_id").notNull(),
    reportSnapshotId: uuid("report_snapshot_id").notNull(),
    kind: reportFileKind("kind").notNull().default("pdf"),
    locale: locale("locale").notNull().default("en"),
    status: reportFileStatus("status").notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    templateVersion: integer("template_version").notNull(),
    storagePath: text("storage_path"),
    byteSize: integer("byte_size"),
    sha256: text("sha256"),
    errorCode: text("error_code"),
    storedAt: timestamp("stored_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("report_file_snapshot_key").on(t.reportSnapshotId, t.kind, t.locale),
    unique("report_file_org_id_key").on(t.organizationId, t.id),
    index("report_file_due_idx").on(t.status, t.lockedUntil),
    index("report_file_request_idx").on(t.reportRequestId),
    sameOrg(
      "report_file_request_fk",
      [t.organizationId, t.reportRequestId],
      [reportRequest.organizationId, reportRequest.id],
    ),
    sameOrg(
      "report_file_snapshot_fk",
      [t.organizationId, t.reportSnapshotId],
      [reportSnapshot.organizationId, reportSnapshot.id],
    ),
  ],
);

export const delivery = app.table(
  "delivery",
  {
    id: id(),
    organizationId: orgId(),
    reportSnapshotId: uuid("report_snapshot_id").notNull(),
    channel: deliveryChannel("channel").notNull().default("email"),
    kind: deliveryKind("kind").notNull(),
    status: deliveryStatus("status").notNull().default("queued"),
    providerMessageId: text("provider_message_id"),
    linkTokenHash: text("link_token_hash").unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    sameOrg(
      "delivery_snapshot_fk",
      [t.organizationId, t.reportSnapshotId],
      [reportSnapshot.organizationId, reportSnapshot.id],
    ),
  ],
);

/** Transactional outbox for third-party side effects. Payloads hold ids, never PII. */
export const integrationEvent = app.table(
  "integration_event",
  {
    id: id(),
    organizationId: orgId().references(() => organization.id),
    provider: text("provider").notNull(),
    kind: text("kind").notNull(),
    dedupeKey: text("dedupe_key").notNull().unique(),
    payload: jsonb("payload").notNull().default({}),
    status: outboxStatus("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lastErrorCode: text("last_error_code"),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("integration_event_due_idx").on(t.status, t.nextAttemptAt)],
);

/**
 * One Stripe Checkout attempt for the paid deep report (ADR-0009). The price and amount
 * come from the server-side Stripe price; status changes only from verified webhooks.
 */
export const purchase = app.table(
  "purchase",
  {
    id: id(),
    organizationId: orgId(),
    reportRequestId: uuid("report_request_id").notNull(),
    status: purchaseStatus("status").notNull().default("pending"),
    stripeCheckoutSessionId: text("stripe_checkout_session_id").unique(),
    stripePaymentIntentId: text("stripe_payment_intent_id").unique(),
    stripePriceId: text("stripe_price_id").notNull(),
    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").notNull(),
    /** The deep scan queued when payment was verified. */
    deepScanRunId: uuid("deep_scan_run_id"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    refundedAt: timestamp("refunded_at", { withTimezone: true }),
    /** Set once when the 24-hour delivery promise was missed and a refund was asked of Stripe (S5). */
    refundRequestedAt: timestamp("refund_requested_at", { withTimezone: true }),
    stripeRefundId: text("stripe_refund_id").unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("purchase_org_id_key").on(t.organizationId, t.id),
    index("purchase_request_idx").on(t.reportRequestId),
    sameOrg(
      "purchase_request_fk",
      [t.organizationId, t.reportRequestId],
      [reportRequest.organizationId, reportRequest.id],
    ),
    sameOrg(
      "purchase_deep_scan_fk",
      [t.organizationId, t.deepScanRunId],
      [scanRun.organizationId, scanRun.id],
    ),
  ],
);

/** Stripe events already applied (webhook dedupe). Written only by app.record_stripe_event. */
export const stripeEvent = app.table("stripe_event", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  receivedAt: createdAt(),
});

/** Fixed-window rate-limit counters. Keys are HMACs, never raw IPs or emails. */
export const rateLimitBucket = app.table(
  "rate_limit_bucket",
  {
    keyHash: text("key_hash").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [
    primaryKey({
      name: "rate_limit_bucket_pk",
      columns: [t.keyHash, t.windowStart],
    }),
  ],
);

/**
 * What the customer told us about their other listings (S6), per business: keyed by the
 * report's business key (normalized name + ZIP), so every later report of the same
 * business uses it. Shown as "you told us", never as something we checked.
 */
export const businessListing = app.table(
  "business_listing",
  {
    id: id(),
    organizationId: orgId().references(() => organization.id),
    businessKey: text("business_key").notNull(),
    site: listingSite("site").notNull(),
    status: listingStatus("status").notNull(),
    url: text("url"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("business_listing_site_key").on(
      t.organizationId,
      t.businessKey,
      t.site,
    ),
  ],
);

/**
 * Application events (S8, change request §17): one row per real step, ids only. Read for
 * the owner's Measures page through app.event_measures (counts, no rows leave).
 */
export const appEvent = app.table(
  "app_event",
  {
    id: id(),
    organizationId: orgId().references(() => organization.id),
    name: text("name").notNull(),
    reportRequestId: uuid("report_request_id"),
    kind: text("kind"),
    data: jsonb("data").notNull().default({}),
    occurredAt: timestamp("occurred_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("app_event_name_time_idx").on(t.name, t.occurredAt),
    index("app_event_report_idx").on(t.reportRequestId),
  ],
);
