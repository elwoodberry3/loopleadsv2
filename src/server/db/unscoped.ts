import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "./client";

/**
 * Named, audited entry points that run before an organization is known. Each wraps one
 * SECURITY DEFINER function with a narrow contract. Nothing else may bypass withOrg().
 */

const upsertLeadResult = z.object({
  lead_id: z.uuid(),
  organization_id: z.uuid(),
  created: z.boolean(),
});

export type UpsertLeadResult = {
  leadId: string;
  organizationId: string;
  created: boolean;
};

/** Finds or creates the lead (and its prospect organization) for an email. */
export async function upsertLead(
  email: string,
  emailNormalized: string,
): Promise<UpsertLeadResult> {
  const rows = await getDb().execute(
    sql`select lead_id, organization_id, created from app.upsert_lead(${email}, ${emailNormalized})`,
  );
  const row = upsertLeadResult.parse(rows[0]);
  return {
    leadId: row.lead_id,
    organizationId: row.organization_id,
    created: row.created,
  };
}
