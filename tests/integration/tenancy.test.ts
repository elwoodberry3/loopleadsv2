import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { tables, upsertLead, withOrg } from "@/server/db";
import { adminUrl, appUrl, TEST_DB } from "./db-urls";

// Raw connections: `app` is the RLS-bound runtime role, `admin` is the owner.
let app: postgres.Sql;
let admin: postgres.Sql;
let categoryId: string;

const uniqueEmail = (tag: string) => `${tag}-${randomUUID()}@example.test`;

async function newLead(tag: string) {
  const email = uniqueEmail(tag);
  return upsertLead(email, email.toLowerCase());
}

async function pgCode(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
    return undefined;
  } catch (e) {
    const err = e as { code?: string; cause?: { code?: string } };
    return err.code ?? err.cause?.code;
  }
}

beforeAll(async () => {
  app = postgres(appUrl(TEST_DB), { max: 1, onnotice: () => {} });
  admin = postgres(adminUrl(TEST_DB), { max: 1, onnotice: () => {} });
  // Not 'interim': that source is reserved for the seeded list (checked in intake.test.ts).
  const [row] = await admin<{ id: string }[]>`
    insert into app.category (slug, label, source) values (${`hvac-${randomUUID()}`}, 'HVAC', 'gbp')
    returning id`;
  categoryId = row!.id;
});
afterAll(async () => {
  await app.end();
  await admin.end();
});

describe("upsert_lead (the only unscoped entry point)", () => {
  it("creates a prospect organization and lead once, then updates", async () => {
    const email = uniqueEmail("Mixed.Case");
    const first = await upsertLead(email, email.toLowerCase());
    const second = await upsertLead(email.toUpperCase(), email.toLowerCase());
    expect(first.created).toBe(true);
    expect(second).toEqual({ ...first, created: false });
    const [org] = await admin<{ kind: string }[]>`
      select kind from app.organization where id = ${first.organizationId}`;
    expect(org?.kind).toBe("prospect");
  });

  it("rejects an email that is not normalized", async () => {
    await expect(
      upsertLead("A@Example.test", "A@Example.test"),
    ).rejects.toThrow();
  });
});

describe("deny by default", () => {
  it("an unscoped query sees no rows even though rows exist", async () => {
    await newLead("exists");
    const [asOwner] = await admin<
      { n: number }[]
    >`select count(*)::int as n from app.lead`;
    const [asApp] = await app<
      { n: number }[]
    >`select count(*)::int as n from app.lead`;
    expect(asOwner?.n).toBeGreaterThan(0);
    expect(asApp?.n).toBe(0);
  });

  it("an unscoped insert is rejected by row level security", async () => {
    const { organizationId } = await newLead("unscoped-insert");
    const code = await pgCode(
      app`insert into app.business (organization_id, name) values (${organizationId}, 'x')`,
    );
    expect(code).toBe("42501");
  });

  it("withOrg refuses a scope that is not a uuid", async () => {
    await expect(withOrg("not-a-uuid", async () => 1)).rejects.toThrow();
  });
});

describe("tenant isolation", () => {
  it("a scoped query sees only its own organization", async () => {
    const a = await newLead("tenant-a");
    const b = await newLead("tenant-b");
    const leads = await withOrg(a.organizationId, (tx) =>
      tx.select().from(tables.lead),
    );
    expect(leads.map((l) => l.id)).toEqual([a.leadId]);
    const bFromA = await withOrg(a.organizationId, (tx) =>
      tx.select().from(tables.lead).where(eq(tables.lead.id, b.leadId)),
    );
    expect(bFromA).toEqual([]);
  });

  it("cannot write rows for another organization", async () => {
    const a = await newLead("write-a");
    const b = await newLead("write-b");
    const code = await pgCode(
      withOrg(a.organizationId, (tx) =>
        tx
          .insert(tables.business)
          .values({ organizationId: b.organizationId, name: "x" }),
      ),
    );
    expect(code).toBe("42501");
  });

  it("cannot reference another organization's parent row (composite FK)", async () => {
    const a = await newLead("fk-a");
    const b = await newLead("fk-b");
    const [bBusiness] = await withOrg(b.organizationId, (tx) =>
      tx
        .insert(tables.business)
        .values({ organizationId: b.organizationId, name: "B" })
        .returning(),
    );
    const code = await pgCode(
      withOrg(a.organizationId, (tx) =>
        tx.insert(tables.location).values({
          organizationId: a.organizationId,
          businessId: bBusiness!.id,
          city: "C",
          region: "TX",
          postalCode: "00000",
        }),
      ),
    );
    expect(code).toBe("23503");
  });
});

describe("integrity", () => {
  async function snapshotFor(orgId: string) {
    return withOrg(orgId, async (tx) => {
      const [biz] = await tx
        .insert(tables.business)
        .values({ organizationId: orgId, name: "Biz", categoryId })
        .returning();
      const [loc] = await tx
        .insert(tables.location)
        .values({
          organizationId: orgId,
          businessId: biz!.id,
          city: "City",
          region: "TX",
          postalCode: "00000",
        })
        .returning();
      const [target] = await tx
        .insert(tables.reportTarget)
        .values({
          organizationId: orgId,
          businessId: biz!.id,
          locationId: loc!.id,
          categoryId,
        })
        .returning();
      const [request] = await tx
        .insert(tables.reportRequest)
        .values({
          organizationId: orgId,
          reportTargetId: target!.id,
          idempotencyKey: randomUUID(),
        })
        .returning();
      const [run] = await tx
        .insert(tables.scanRun)
        .values({
          organizationId: orgId,
          reportRequestId: request!.id,
          provider: "test",
          dataMode: "fixture",
        })
        .returning();
      const [snap] = await tx
        .insert(tables.reportSnapshot)
        .values({
          organizationId: orgId,
          reportRequestId: request!.id,
          scanRunId: run!.id,
          schemaVersion: 1,
          dataMode: "fixture",
          payload: { ok: true },
        })
        .returning();
      return snap!;
    });
  }

  it("report snapshots cannot be updated or deleted, even by the owner", async () => {
    const { organizationId } = await newLead("snapshot");
    const snap = await snapshotFor(organizationId);
    const update = await pgCode(
      withOrg(organizationId, (tx) =>
        tx
          .update(tables.reportSnapshot)
          .set({ payload: { ok: false } })
          .where(eq(tables.reportSnapshot.id, snap.id)),
      ),
    );
    // Runtime role: no UPDATE/DELETE grant at all.
    expect(update).toBe("42501");
    // Owner: the immutability trigger still rejects both.
    expect(
      await pgCode(
        admin`update app.report_snapshot set schema_version = 2 where id = ${snap.id}`,
      ),
    ).toBe("55000");
    expect(
      await pgCode(
        admin`delete from app.report_snapshot where id = ${snap.id}`,
      ),
    ).toBe("55000");
  });

  it("consent is append-only", async () => {
    const { organizationId, leadId } = await newLead("consent");
    const [row] = await withOrg(organizationId, (tx) =>
      tx
        .insert(tables.consent)
        .values({
          organizationId,
          leadId,
          purpose: "marketing_email",
          granted: false,
          textVersion: "test-v1",
          source: "test",
        })
        .returning(),
    );
    expect(
      await pgCode(
        admin`update app.consent set granted = true where id = ${row!.id}`,
      ),
    ).toBe("55000");
  });
});

describe("runtime role privileges", () => {
  it("cannot delete, escalate, or change the schema", async () => {
    expect(await pgCode(app`delete from app.lead`)).toBe("42501");
    expect(await pgCode(app.unsafe("set role postgres"))).toBe("42501");
    expect(
      await pgCode(app.unsafe("alter table app.lead add column x int")),
    ).toBe("42501");
    expect(await pgCode(app.unsafe("create table app.x (id int)"))).toBe(
      "42501",
    );
    expect(await pgCode(app`select * from app.rate_limit_bucket`)).toBe(
      "42501",
    );
  });
});
