import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { reportAcquisitionSchema } from "@/contracts/acquisition";
import type { AuthProvider } from "@/integrations/supabase-auth/client";
import {
  createTestAuth,
  TEST_SIGN_IN_CODE,
} from "@/integrations/supabase-auth/test-provider";
import { currentAccount, verifySignInCode } from "@/use-cases/accounts/auth";
import { startAccountReport } from "@/use-cases/accounts/library";
import { adminUrl, TEST_DB } from "./db-urls";
import { fillAndSubmit } from "./support/calculator";
import { touchCookie, uniqueEmail } from "./support/funnel";

let admin: postgres.Sql;
const provider: AuthProvider = createTestAuth("integration-secret");

beforeAll(() => {
  admin = postgres(adminUrl(TEST_DB), { max: 1, onnotice: () => {} });
});
afterAll(async () => {
  await admin.end();
});

async function requestRow(scanRunId: string) {
  const [r] = await admin<
    {
      id: string;
      acquisition_channel: string | null;
      acquisition: unknown;
      organization_id: string;
    }[]
  >`select rr.id, rr.acquisition_channel, rr.acquisition, rr.organization_id
    from app.report_request rr join app.scan_run s on s.report_request_id = rr.id
    where s.id = ${scanRunId}`;
  return r!;
}

describe("acquisition per report (S7, FR-ACQ-001 to 004)", () => {
  it("tags a landing-page report and keeps its campaign touch", async () => {
    const { result } = await fillAndSubmit({
      lead: {
        cookies: {
          attributionFirst: touchCookie({
            utm_source: "google",
            utm_campaign: "spring",
          }),
          attributionLast: touchCookie({ utm_source: "google" }),
        },
      },
    });
    if (result.kind !== "submitted" || !result.scanRunId) throw new Error();
    const row = await requestRow(result.scanRunId);
    expect(row.acquisition_channel).toBe("campaign_landing");
    const acq = reportAcquisitionSchema.parse(row.acquisition);
    expect(acq.first).toMatchObject({
      utmSource: "google",
      utmCampaign: "spring",
      referrerHost: "www.google.com",
    });
    expect(acq.last).toMatchObject({ utmSource: "google" });
  });

  it("tags a website sign-up, with no campaign data recorded as none rather than guessed", async () => {
    const { result } = await fillAndSubmit({ lead: { channel: "website" } });
    if (result.kind !== "submitted" || !result.scanRunId) throw new Error();
    const row = await requestRow(result.scanRunId);
    expect(row.acquisition_channel).toBe("website");
    expect(row.acquisition).toEqual({ first: null, last: null });
    const [consent] = await admin<{ source: string }[]>`
      select c.source from app.consent c
      where c.organization_id = ${row.organization_id} limit 1`;
    expect(consent!.source).toBe("website_register");
  });

  it("tags a report started inside the account, and keeps the lead's first touch", async () => {
    const email = uniqueEmail("Acq");
    const first = await fillAndSubmit({
      email,
      lead: {
        cookies: { attributionFirst: touchCookie({ utm_source: "bing" }) },
      },
    });
    if (first.result.kind !== "submitted") throw new Error();
    const v = await verifySignInCode({
      email,
      code: TEST_SIGN_IN_CODE,
      locale: "en",
      origin: "https://x.vercel.app",
      provider,
    });
    if (!v.ok) throw new Error(v.error);
    const state = await currentAccount({
      access: v.signedIn.session.accessToken,
      refresh: undefined,
      provider,
    });
    if (state.state !== "signed_in") throw new Error(state.state);
    const started = await startAccountReport(state.account);
    const second = await fillAndSubmit({ email, token: started!.token });
    if (second.result.kind !== "submitted" || !second.result.scanRunId)
      throw new Error(second.result.kind);
    const row = await requestRow(second.result.scanRunId);
    expect(row.acquisition_channel).toBe("account");
    expect(reportAcquisitionSchema.parse(row.acquisition).first).toMatchObject({
      utmSource: "bing",
    });
  });

  it("refuses an unknown channel at the database", async () => {
    await expect(
      admin`update app.report_request set acquisition_channel = 'tiktok'
        where id = (select id from app.report_request limit 1)`,
    ).rejects.toThrow(/report_request_acquisition_channel_check/);
  });
});
