import { describe, expect, it, vi } from "vitest";
import {
  maskEmail,
  parseReturnPath,
  parseSignInError,
  signInCodeSchema,
  signInEmailSchema,
} from "@/contracts/auth";
import { escapeHtml, renderSimpleEmail } from "@/domain/email/render";
import { createResendClient } from "@/integrations/resend/client";
import { createSupabaseAuth } from "@/integrations/supabase-auth/client";
import {
  createTestAuth,
  TEST_SIGN_IN_CODE,
} from "@/integrations/supabase-auth/test-provider";
import {
  isAuthTestMode,
  resendConfig,
  supabaseAuthConfig,
} from "@/server/config";
import { assertSafeRuntimeConfig } from "@/server/startup-checks";
import { welcomeEmail } from "@/use-cases/accounts/emails";

const json = (status: number, body: unknown) =>
  vi.fn(
    async () => new Response(JSON.stringify(body), { status }),
  ) as unknown as typeof fetch;

describe("sign-in inputs", () => {
  it("returns only to known pages", () => {
    expect(parseReturnPath("/check")).toBe("/check");
    for (const bad of [
      "//evil.com",
      "https://evil.com",
      "/account/../x",
      "/api/x",
      null,
      ["/check"],
    ])
      expect(parseReturnPath(bad)).toBe("/account");
  });
  it("validates emails and 6-digit codes", () => {
    expect(signInEmailSchema.safeParse(" a@b.co ").data).toBe("a@b.co");
    expect(signInEmailSchema.safeParse("nope").success).toBe(false);
    expect(signInCodeSchema.safeParse("123456").success).toBe(true);
    expect(signInCodeSchema.safeParse("12345a").success).toBe(false);
    expect(parseSignInError("code_expired")).toBe("code_expired");
    expect(parseSignInError("<script>")).toBeNull();
    expect(maskEmail("jane@example.com")).toBe("j•••@example.com");
  });
});

describe("config and startup", () => {
  it("never allows test sign-in on a Vercel deployment", () => {
    expect(isAuthTestMode({ AUTH_TEST_MODE: "true" })).toBe(true);
    expect(
      isAuthTestMode({ AUTH_TEST_MODE: "true", VERCEL_ENV: "preview" }),
    ).toBe(false);
    expect(() =>
      assertSafeRuntimeConfig({
        AUTH_TEST_MODE: "true",
        VERCEL_ENV: "preview",
      }),
    ).toThrow(/AUTH_TEST_MODE/);
    expect(() =>
      assertSafeRuntimeConfig({ AUTH_TEST_MODE: "true" }),
    ).not.toThrow();
  });
  it("accepts only a Supabase project URL and real-looking Resend settings", () => {
    expect(
      supabaseAuthConfig({
        SUPABASE_URL: "https://abc.supabase.co",
        SUPABASE_PUBLISHABLE_KEY: "k",
      }),
    ).toEqual({
      url: "https://abc.supabase.co",
      publishableKey: "k",
    });
    expect(
      supabaseAuthConfig({
        SUPABASE_URL: "https://evil.com",
        SUPABASE_PUBLISHABLE_KEY: "k",
      }),
    ).toBeNull();
    expect(
      resendConfig({
        RESEND_API_KEY: "re_x",
        EMAIL_FROM: "LoopLeads <no-reply@loopleads.app>",
      }),
    ).not.toBeNull();
    expect(
      resendConfig({ RESEND_API_KEY: "x", EMAIL_FROM: "a@b.c" }),
    ).toBeNull();
  });
});

describe("Supabase Auth client", () => {
  const cfg = { url: "https://abc.supabase.co", publishableKey: "pk" };
  const session = {
    access_token: "access-token-1234",
    refresh_token: "refresh-1",
    expires_in: 3600,
    user: {
      id: "4b7c2b8e-1111-4222-8333-444455556666",
      email: "jane@example.com",
    },
  };
  it("sends a code without a magic link redirect", async () => {
    const f = json(200, {});
    expect(
      await createSupabaseAuth({ ...cfg, fetch: f }).sendCode(
        "jane@example.com",
      ),
    ).toEqual({ ok: true });
    const [url, init] = (
      f as unknown as { mock: { calls: [string, RequestInit][] } }
    ).mock.calls[0]!;
    expect(url).toBe("https://abc.supabase.co/auth/v1/otp");
    expect(JSON.parse(init.body as string)).toEqual({
      email: "jane@example.com",
      create_user: true,
    });
  });
  it("reports Supabase's reason when it cannot send a code, without personal data", async () => {
    expect(
      await createSupabaseAuth({
        ...cfg,
        fetch: json(500, {
          code: 500,
          error_code: "unexpected_failure",
          msg: "Error sending confirmation email to jane@example.com",
        }),
      }).sendCode("jane@example.com"),
    ).toEqual({
      ok: false,
      code: "provider_error",
      provider: { status: 500, code: "unexpected_failure" },
    });
    expect(
      await createSupabaseAuth({
        ...cfg,
        fetch: json(400, { error_code: "jane@example.com" }),
      }).sendCode("jane@example.com"),
    ).toMatchObject({ provider: { status: 400, code: null } });
  });
  it("maps verify results and errors", async () => {
    const ok = await createSupabaseAuth({
      ...cfg,
      fetch: json(200, session),
    }).verifyCode("jane@example.com", "123456");
    expect(ok).toMatchObject({
      ok: true,
      session: { user: { email: "jane@example.com" }, expiresIn: 3600 },
    });
    expect(
      await createSupabaseAuth({
        ...cfg,
        fetch: json(403, { error_code: "otp_expired" }),
      }).verifyCode("a@b.co", "1"),
    ).toEqual({ ok: false, code: "expired_code" });
    expect(
      await createSupabaseAuth({
        ...cfg,
        fetch: json(403, { error_code: "otp_disabled" }),
      }).verifyCode("a@b.co", "1"),
    ).toEqual({ ok: false, code: "invalid_code" });
    expect(
      await createSupabaseAuth({
        ...cfg,
        fetch: json(429, { error_code: "over_email_send_rate_limit" }),
      }).sendCode("a@b.co"),
    ).toEqual({
      ok: false,
      code: "rate_limited",
      provider: { status: 429, code: "over_email_send_rate_limit" },
    });
    expect(
      await createSupabaseAuth({
        ...cfg,
        fetch: json(200, { access_token: "x" }),
      }).verifyCode("a@b.co", "1"),
    ).toEqual({ ok: false, code: "provider_error" });
  });
});

describe("test sign-in provider", () => {
  it("accepts only the fixed code and rejects forged or expired tokens", async () => {
    let now = Date.parse("2026-12-12T00:00:00Z");
    const p = createTestAuth("secret-a", () => now);
    expect(await p.verifyCode("a@b.co", "123456")).toEqual({
      ok: false,
      code: "invalid_code",
    });
    const v = await p.verifyCode("A@b.co", TEST_SIGN_IN_CODE);
    if (!v.ok) throw new Error("expected ok");
    expect(await p.getUser(v.session.accessToken)).toMatchObject({
      ok: true,
      user: { id: v.session.user.id },
    });
    // Refresh tokens are not access tokens, and other secrets do not verify.
    expect((await p.getUser(v.session.refreshToken)).ok).toBe(false);
    expect(
      (await createTestAuth("secret-b").getUser(v.session.accessToken)).ok,
    ).toBe(false);
    now += 2 * 3600 * 1000;
    expect((await p.getUser(v.session.accessToken)).ok).toBe(false);
    expect((await p.refresh(v.session.refreshToken)).ok).toBe(true);
  });
});

describe("emails", () => {
  it("escapes values and refuses unsafe links", () => {
    expect(escapeHtml(`<a href="x">&'`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&amp;&#39;",
    );
    expect(() =>
      renderSimpleEmail({
        lang: "en",
        heading: "h",
        paragraphs: [],
        button: { label: "b", url: "javascript:alert(1)" },
        footer: "f",
      }),
    ).toThrow();
  });
  it("builds the welcome email in each language with a link to the account", () => {
    const en = welcomeEmail("en", "https://loopleads.app");
    expect(en.subject).toBe("Welcome to LoopLeads");
    expect(en.html).toContain('href="https://loopleads.app/account"');
    expect(en.text).toContain("https://loopleads.app/account");
    const es = welcomeEmail("es", "https://x.vercel.app");
    expect(es.subject).toBe("Bienvenido a LoopLeads");
    expect(es.html).toContain('href="https://x.vercel.app/es/account"');
    expect(es.html).toContain('lang="es"');
  });
  it("sends through Resend with an idempotency key and classifies failures", async () => {
    const f = json(200, { id: "em_1" });
    const r = await createResendClient({ apiKey: "re_x", fetch: f }).send({
      from: "LoopLeads <no-reply@loopleads.app>",
      to: "jane@example.com",
      subject: "s",
      html: "<p>h</p>",
      text: "t",
      idempotencyKey: "welcome-1",
    });
    expect(r).toEqual({ ok: true, id: "em_1" });
    const init = (f as unknown as { mock: { calls: [string, RequestInit][] } })
      .mock.calls[0]![1];
    expect((init.headers as Record<string, string>)["idempotency-key"]).toBe(
      "welcome-1",
    );
    const bad = await createResendClient({
      apiKey: "re_x",
      fetch: json(422, { name: "validation_error" }),
    }).send({
      from: "a@b.c",
      to: "x",
      subject: "s",
      html: "h",
      text: "t",
      idempotencyKey: "k",
    });
    expect(bad).toMatchObject({
      ok: false,
      retryable: false,
      code: "resend_422",
    });
    const busy = await createResendClient({
      apiKey: "re_x",
      fetch: json(429, {}),
    }).send({
      from: "a@b.c",
      to: "x",
      subject: "s",
      html: "h",
      text: "t",
      idempotencyKey: "k",
    });
    expect(busy).toMatchObject({ ok: false, retryable: true });
  });
});
