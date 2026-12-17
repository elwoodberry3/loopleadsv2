import "server-only";
import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { tables, withOrg } from "@/server/db";

const pdfStored = (kind: "baseline" | "deep") => sql<boolean>`exists (
  select 1 from app.report_file f
  join app.report_snapshot s on s.id = f.report_snapshot_id
  join app.scan_run r on r.id = s.scan_run_id
  where f.report_request_id = ${tables.reportRequest.id}
    and f.status = 'stored' and r.kind = ${kind})`;

/** The latest purchase of the request, a paid or refunded one first. */
const latestPurchase = sql`(select json_build_object(
    'status', p.status, 'amountCents', p.amount_cents, 'currency', p.currency,
    'paidAt', p.paid_at, 'createdAt', p.created_at,
    'refundRequested', p.refund_requested_at is not null)
  from app.purchase p where p.report_request_id = ${tables.reportRequest.id}
  order by (p.status in ('paid', 'refunded')) desc, p.created_at desc limit 1)`;

const latestDeepRun = sql`(select json_build_object(
    'status', r.status, 'started', r.budget_usd is not null, 'errorCode', r.error_code)
  from app.scan_run r where r.report_request_id = ${tables.reportRequest.id} and r.kind = 'deep'
  order by r.created_at desc limit 1)`;

const deepSnapshot = sql<boolean>`exists (
  select 1 from app.report_snapshot s join app.scan_run r on r.id = s.scan_run_id
  where r.report_request_id = ${tables.reportRequest.id} and r.kind = 'deep')`;

export type LibraryRow = {
  id: string;
  status: "pending" | "scanning" | "ready" | "failed";
  createdAt: Date;
  businessName: string;
  city: string;
  region: string;
  pdfStored: boolean;
  purchase: {
    status: "pending" | "paid" | "failed" | "refunded";
    amountCents: number | null;
    currency: string | null;
    paidAt: Date | null;
    createdAt: Date;
    refundRequested: boolean;
  } | null;
  deepRun: {
    status: "queued" | "running" | "partial" | "complete" | "failed";
    started: boolean;
    errorCode: string | null;
  } | null;
  deepSnapshot: boolean;
  deepPdfStored: boolean;
};

/** Every report of the organization, newest first, with its purchase and full-report state. */
export async function listLibrary(
  organizationId: string,
  opts: { reportRequestId?: string; limit?: number } = {},
): Promise<LibraryRow[]> {
  const rows = await withOrg(organizationId, (tx) => {
    const q = tx
      .select({
        id: tables.reportRequest.id,
        status: tables.reportRequest.status,
        createdAt: tables.reportRequest.createdAt,
        businessName: tables.business.name,
        city: tables.location.city,
        region: tables.location.region,
        pdfStored: pdfStored("baseline"),
        purchase: sql<unknown>`${latestPurchase}`,
        deepRun: sql<unknown>`${latestDeepRun}`,
        deepSnapshot,
        deepPdfStored: pdfStored("deep"),
      })
      .from(tables.reportRequest)
      .innerJoin(
        tables.reportTarget,
        eq(tables.reportTarget.id, tables.reportRequest.reportTargetId),
      )
      .innerJoin(
        tables.business,
        eq(tables.business.id, tables.reportTarget.businessId),
      )
      .innerJoin(
        tables.location,
        eq(tables.location.id, tables.reportTarget.locationId),
      );
    return (
      opts.reportRequestId
        ? q.where(eq(tables.reportRequest.id, opts.reportRequestId))
        : q
    )
      .orderBy(desc(tables.reportRequest.createdAt))
      .limit(opts.limit ?? 100);
  });
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    createdAt: r.createdAt,
    businessName: r.businessName,
    city: r.city,
    region: r.region,
    pdfStored: r.pdfStored,
    purchase: parsePurchase(r.purchase),
    deepRun: parseRun(r.deepRun),
    deepSnapshot: r.deepSnapshot,
    deepPdfStored: r.deepPdfStored,
  }));
}

const purchaseJson = z
  .object({
    status: z.enum(["pending", "paid", "failed", "refunded"]),
    amountCents: z.number().int().nullable(),
    currency: z.string().nullable(),
    paidAt: z.coerce.date().nullable(),
    createdAt: z.coerce.date(),
    refundRequested: z.boolean(),
  })
  .nullable();

const runJson = z
  .object({
    status: z.enum(["queued", "running", "partial", "complete", "failed"]),
    started: z.boolean(),
    errorCode: z.string().nullable(),
  })
  .nullable();

function parsePurchase(v: unknown): LibraryRow["purchase"] {
  return purchaseJson.parse(v ?? null);
}

function parseRun(v: unknown): LibraryRow["deepRun"] {
  return runJson.parse(v ?? null);
}
