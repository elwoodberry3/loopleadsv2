import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ResendClient } from "@/integrations/resend/client";
import type { AuthProvider } from "@/integrations/supabase-auth/client";
import {
  createTestAuth,
  TEST_SIGN_IN_CODE,
} from "@/integrations/supabase-auth/test-provider";
import {
  currentAccount,
  requestSignInCode,
  verifySignInCode,
} from "@/use-cases/accounts/auth";
import { drainOutbox } from "@/use-cases/outbox/drain";
import { adminUrl, TEST_DB } from "./db-urls";
import { captureLogs, submit, uniqueEmail } from "./support/funnel";

let admin: postgres.Sql;
const provider: AuthProvider = createTestAuth("integration-secret");
const origin = "https://loopleads-git-x-loop-leads.vercel.app";

beforeAll(() => {
  admin = postgres(adminUrl(TEST_DB), { max: 1, onnotice: () => {} });
});
afterAll(async () => {
  await admin.end();
});

async function signIn(email: string, locale: "en" | "es" = "en") {
  const r = await verifySignInCode({
    email,
    code: TEST_SIGN_IN_CODE,
    locale,
    origin,
    provider,
  });
  if (!r.ok) throw new Error(r.error);
  return r.signedIn;
}

function fakeResend() {
  const sent: {
    to: string;
    subject: string;
    html: string;
    idempotencyKey: string;
  }[] = [];
  const client = {
    send: vi.fn(async (e: (typeof sent)[number]) => {
      sent.push(e);
      return { ok: true as const, id: `em_${sent.length}` };
    }),
  } as unknown as ResendClient;
  return {
    sent,
    resend: { client, from: "LoopLeads <no-reply@loopleads.app>" },
  };
}

describe("accounts (ADR-0010)", () => {
  it("joins the lead's organization when the verified email made a lead", async () => {
    const email = uniqueEmail("Account");
    const lead = await submit({ email, category: "hvac" });
    if (lead.kind !== "accepted") throw new Error(lead.kind);
    const [leadOrg] = await admin<{ organization_id: string }[]>`
      select organization_id from app.lead where email_normalized = ${email.toLowerCase()}`;

    const first = await signIn(email.toUpperCase(), "es");
    expect(first.created).toBe(true);
    expect(first.organizationId).toBe(leadOrg!.organization_id);
    expect(first.welcomeEventId).toBeTruthy();

    // Signing in again reuses everything and queues no second welcome email.
    const again = await signIn(email);
    expect(again).toMatchObject({
      userId: first.userId,
      organizationId: first.organizationId,
      created: false,
      welcomeEventId: null,
    });
    const [members] = await admin<{ n: number }[]>`
      select count(*)::int as n from app.membership where user_id = ${first.userId}`;
    expect(members!.n).toBe(1);
  });

  it("gives a new customer their own organization and sends one welcome email", async () => {
    const email = uniqueEmail("Direct");
    const first = await signIn(email, "es");
    const [org] = await admin<{ n: number }[]>`
      select count(*)::int as n from app.lead where organization_id = ${first.organizationId}`;
    expect(org!.n).toBe(0);

    const { sent, resend } = fakeResend();
    const { output } = await captureLogs(() =>
      drainOutbox({ hubspot: null, resend, ids: [first.welcomeEventId!] }),
    );
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      to: email,
      subject: "Bienvenido a LoopLeads",
      idempotencyKey: `welcome-${first.userId}`,
    });
    expect(sent[0]!.html).toContain(`${origin}/es/account`);
    expect(output).not.toContain(email);
    const [event] = await admin<{ status: string }[]>`
      select status from app.integration_event where id = ${first.welcomeEventId!}`;
    expect(event!.status).toBe("done");
  });

  it("knows who is signed in, and when to refresh or sign in again", async () => {
    const email = uniqueEmail("Session");
    const s = await signIn(email);
    expect(
      await currentAccount({
        access: s.session.accessToken,
        refresh: undefined,
        provider,
      }),
    ).toEqual({
      state: "signed_in",
      account: {
        userId: s.userId,
        organizationId: s.organizationId,
        email,
        locale: "en",
      },
    });
    expect(
      await currentAccount({
        access: "test.forged.token",
        refresh: s.session.refreshToken,
        provider,
      }),
    ).toEqual({ state: "refresh" });
    expect(
      await currentAccount({ access: undefined, refresh: undefined, provider }),
    ).toEqual({
      state: "signed_out",
    });
  });

  it("refuses to attach one email to two different sign-in identities", async () => {
    const email = uniqueEmail("Twice");
    await signIn(email);
    const other = createTestAuth("a-different-secret");
    await expect(
      verifySignInCode({
        email,
        code: TEST_SIGN_IN_CODE,
        locale: "en",
        origin,
        provider: other,
      }),
    ).rejects.toThrow();
  });

  it("limits code requests per email and drops honeypot posts silently", async () => {
    const email = uniqueEmail("Limit");
    const send = vi.fn(async () => ({ ok: true as const }));
    const counting = { ...provider, sendCode: send };
    expect(
      await requestSignInCode({
        email,
        honeypot: "bot",
        ip: null,
        provider: counting,
      }),
    ).toEqual({
      ok: true,
      email,
    });
    expect(send).not.toHaveBeenCalled();
    const results = [];
    for (let i = 0; i < 6; i++)
      results.push(
        await requestSignInCode({
          email,
          honeypot: null,
          ip: null,
          provider: counting,
        }),
      );
    expect(results.slice(0, 5).every((r) => r.ok)).toBe(true);
    expect(results[5]).toEqual({ ok: false, error: "rate_limited" });
    expect(send).toHaveBeenCalledTimes(5);
  });
});
