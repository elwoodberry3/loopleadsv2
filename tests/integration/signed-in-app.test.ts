import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthProvider } from "@/integrations/supabase-auth/client";
import {
  createTestAuth,
  TEST_SIGN_IN_CODE,
} from "@/integrations/supabase-auth/test-provider";
import {
  currentAccount,
  verifySignInCode,
  type Account,
} from "@/use-cases/accounts/auth";
import {
  chooseEmailLanguage,
  getLibrary,
  getLibraryItem,
  getListings,
  startAccountReport,
  updateListings,
} from "@/use-cases/accounts/library";
import { getCalculatorView } from "@/use-cases/intake/calculator";
import { processScanRuns } from "@/use-cases/scan/baseline";
import { fixtureProviders } from "@/use-cases/scan/providers";
import { adminUrl, TEST_DB } from "./db-urls";
import { fillAndSubmit } from "./support/calculator";
import { uniqueEmail } from "./support/funnel";

let admin: postgres.Sql;
const provider: AuthProvider = createTestAuth("integration-secret");
const origin = "https://loopleads-git-x-loop-leads.vercel.app";

beforeAll(() => {
  admin = postgres(adminUrl(TEST_DB), { max: 1, onnotice: () => {} });
});
afterAll(async () => {
  await admin.end();
});

/** A customer with a finished free report, signed in. */
async function customer(locale: "en" | "es" = "en") {
  const { email, result } = await fillAndSubmit({
    email: uniqueEmail("S6"),
  });
  if (result.kind !== "submitted" || !result.scanRunId)
    throw new Error("not submitted");
  await processScanRuns((t) => fixtureProviders(t.businessName), {
    ids: [result.scanRunId],
  });
  const [r] = await admin<{ report_request_id: string }[]>`
    select report_request_id from app.scan_run where id = ${result.scanRunId}`;
  const v = await verifySignInCode({
    email,
    code: TEST_SIGN_IN_CODE,
    locale,
    origin,
    provider,
  });
  if (!v.ok) throw new Error(v.error);
  const state = await currentAccount({
    access: v.signedIn.session.accessToken,
    refresh: undefined,
    provider,
  });
  if (state.state !== "signed_in") throw new Error(state.state);
  return {
    email,
    account: state.account,
    reportRequestId: r!.report_request_id,
  };
}

describe("signed-in library (S6)", () => {
  it("lists the account's reports with their status, and nobody else's", async () => {
    const a = await customer();
    const b = await customer();
    const lib = await getLibrary(a.account);
    expect(lib.items.map((i) => i.id)).toEqual([a.reportRequestId]);
    expect(lib.items[0]).toMatchObject({ full: null });
    expect(["ready", "preparing"]).toContain(lib.items[0]!.free);
    expect(await getLibraryItem(a.account, b.reportRequestId)).toBeNull();
  });

  it("shows a pending purchase as awaiting payment and a paid one with its payment", async () => {
    const a = await customer();
    const [p] = await admin<{ id: string }[]>`
      insert into app.purchase (organization_id, report_request_id, status, stripe_price_id,
        amount_cents, currency, created_at)
      values (${a.account.organizationId}, ${a.reportRequestId}, 'pending', 'price_test',
        7999, 'usd', now() - interval '5 minutes')
      returning id`;
    let item = await getLibraryItem(a.account, a.reportRequestId);
    expect(item).toMatchObject({
      full: "awaiting_payment",
      payment: null,
      confirmingTooLong: true,
    });
    await admin`update app.purchase set status = 'paid', paid_at = now() where id = ${p!.id}`;
    item = await getLibraryItem(a.account, a.reportRequestId);
    expect(item?.full).toBe("queued");
    expect(item?.payment).toMatchObject({ amountCents: 7999, currency: "usd" });
    expect(item?.payment?.paidAt).toBeInstanceOf(Date);
    expect(item?.confirmingTooLong).toBe(false);
  });
});

describe("start a new report (S6)", () => {
  it("opens a calculator session for the account's own lead, without the landing form", async () => {
    const a = await customer();
    const started = await startAccountReport(a.account);
    expect(started).not.toBeNull();
    const view = await getCalculatorView(started!.token, undefined);
    expect(view.state).toBe("active");
    if (view.state === "active") expect(view.email).toBe(a.email);
  });

  it("returns null for an account without a lead", async () => {
    const [org] = await admin<{ id: string }[]>`
      insert into app.organization (kind) values ('prospect') returning id`;
    const account: Account = {
      userId: "00000000-0000-4000-8000-000000000001",
      organizationId: org!.id,
      email: "nobody@example.com",
      locale: "en",
    };
    expect(await startAccountReport(account)).toBeNull();
  });
});

describe("listings (S6)", () => {
  it("saves per business, replaces earlier answers, and stays inside the organization", async () => {
    const a = await customer();
    const b = await customer();
    expect(await getListings(a.account, a.reportRequestId)).toEqual([]);
    expect(
      await updateListings(a.account, a.reportRequestId, [
        { site: "bing", status: "not_listed", url: null },
        { site: "facebook", status: "listed", url: "https://facebook.com/a" },
      ]),
    ).toBe(true);
    expect(
      await updateListings(a.account, a.reportRequestId, [
        { site: "facebook", status: "unsure", url: null },
      ]),
    ).toBe(true);
    expect(await getListings(a.account, a.reportRequestId)).toEqual([
      { site: "facebook", status: "unsure", url: null },
    ]);
    // Another account can't read or write them through its own session.
    expect(await getListings(b.account, a.reportRequestId)).toBeNull();
    expect(
      await updateListings(b.account, a.reportRequestId, [
        { site: "bing", status: "listed", url: null },
      ]),
    ).toBe(false);
    const [row] = await admin<{ n: number }[]>`
      select count(*)::int as n from app.business_listing
      where organization_id = ${b.account.organizationId}`;
    expect(row!.n).toBe(0);
  });

  it("refuses a link that isn't https at the database too", async () => {
    const a = await customer();
    await expect(
      admin`insert into app.business_listing (organization_id, business_key, site, status, url)
        values (${a.account.organizationId}, 'k', 'bing', 'listed', 'http://x.example')`,
    ).rejects.toThrow(/business_listing_url_check/);
  });
});

describe("email language (S6)", () => {
  it("keeps the language chosen in Settings after a later sign-in", async () => {
    const a = await customer("en");
    await chooseEmailLanguage(a.account, "es");
    const again = await verifySignInCode({
      email: a.email,
      code: TEST_SIGN_IN_CODE,
      locale: "en",
      origin,
      provider,
    });
    expect(again.ok).toBe(true);
    const [u] = await admin<{ locale: string; chosen: boolean }[]>`
      select locale, locale_chosen_at is not null as chosen
      from app.app_user where id = ${a.account.userId}`;
    expect(u).toEqual({ locale: "es", chosen: true });
  });

  it("still follows the latest sign-in when no language was chosen", async () => {
    const a = await customer("en");
    await verifySignInCode({
      email: a.email,
      code: TEST_SIGN_IN_CODE,
      locale: "es",
      origin,
      provider,
    });
    const [u] = await admin<{ locale: string }[]>`
      select locale from app.app_user where id = ${a.account.userId}`;
    expect(u!.locale).toBe("es");
  });
});
