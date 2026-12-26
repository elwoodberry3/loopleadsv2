import "server-only";
import { trackEvent } from "@/server/events/store";
import {
  signInCodeSchema,
  signInEmailSchema,
  type SignInError,
} from "@/contracts/auth";
import { normalizeEmail } from "@/domain/lead/normalize-email";
import {
  createSupabaseAuth,
  type AuthProvider,
  type AuthSession,
} from "@/integrations/supabase-auth/client";
import { createTestAuth } from "@/integrations/supabase-auth/test-provider";
import { ensureAccount, resolveAccount } from "@/server/accounts/store";
import {
  isAuthTestMode,
  sessionSecret,
  supabaseAuthConfig,
} from "@/server/config";
import { log } from "@/server/log";
import { queueReportReadyEmails } from "@/server/reports/notify-store";
import {
  hmacKey,
  signValue,
  verifySignedValue,
} from "@/server/security/crypto";
import { withinRateLimit } from "@/server/security/rate-limit";

/** Sign-in provider: Supabase Auth, or the fixed-code test provider in test runs. */
export function authProvider(): AuthProvider | null {
  if (isAuthTestMode()) return createTestAuth(sessionSecret());
  const cfg = supabaseAuthConfig();
  return cfg ? createSupabaseAuth(cfg) : null;
}

export const isSignInAvailable = () => authProvider() !== null;

const LIMITS = {
  codeByIp: { windowSeconds: 15 * 60, max: 10 },
  codeByEmail: { windowSeconds: 15 * 60, max: 5 },
  verifyByEmail: { windowSeconds: 15 * 60, max: 10 },
} as const;

export type PendingSignIn = { email: string; exp: number };

/** Signed cookie value for the pending sign-in (the email awaiting its code). */
export function pendingSignInValue(
  email: string,
  ttlSeconds: number,
  now = Date.now(),
): string {
  return signValue({ email, exp: Math.floor(now / 1000) + ttlSeconds });
}

export function readPendingSignIn(
  value: string | undefined,
  now = Date.now(),
): PendingSignIn | null {
  const v = verifySignedValue(value) as PendingSignIn | null;
  if (!v || typeof v.email !== "string" || typeof v.exp !== "number")
    return null;
  return v.exp > now / 1000 ? v : null;
}

/** Step 1: send a one-time code. Bots (honeypot) get the same answer as people. */
export async function requestSignInCode(input: {
  email: unknown;
  honeypot: unknown;
  ip: string | null;
  provider?: AuthProvider | null;
}): Promise<{ ok: true; email: string } | { ok: false; error: SignInError }> {
  const parsed = signInEmailSchema.safeParse(input.email);
  if (!parsed.success) return { ok: false, error: "email_invalid" };
  const email = parsed.data;
  if (input.honeypot) return { ok: true, email };
  const provider =
    input.provider === undefined ? authProvider() : input.provider;
  if (!provider) return { ok: false, error: "unavailable" };
  const within = await Promise.all([
    input.ip
      ? withinRateLimit(
          hmacKey("signinip", input.ip),
          LIMITS.codeByIp.windowSeconds,
          LIMITS.codeByIp.max,
        )
      : true,
    withinRateLimit(
      hmacKey("signinemail", normalizeEmail(email)),
      LIMITS.codeByEmail.windowSeconds,
      LIMITS.codeByEmail.max,
    ),
  ]);
  if (within.includes(false)) {
    log.warn("auth.code_rate_limited", {});
    return { ok: false, error: "rate_limited" };
  }
  const sent = await provider.sendCode(email);
  if (!sent.ok) {
    // Supabase's status and code say why (e.g. 500 unexpected_failure = its email sender failed).
    log.warn("auth.code_send_failed", {
      code: sent.code,
      providerStatus: sent.provider?.status ?? null,
      providerCode: sent.provider?.code ?? null,
    });
    return {
      ok: false,
      error: sent.code === "rate_limited" ? "rate_limited" : "unavailable",
    };
  }
  log.info("auth.code_sent", {});
  return { ok: true, email };
}

export type SignedIn = {
  session: AuthSession;
  userId: string;
  organizationId: string;
  created: boolean;
  welcomeEventId: string | null;
  /** Outbox events to deliver now: the welcome email and any "report ready" emails. */
  notifyEventIds: string[];
};

/** Step 2: check the code; on success link the verified identity to its account. */
export async function verifySignInCode(input: {
  email: string;
  code: unknown;
  locale: "en" | "es";
  origin: string;
  provider?: AuthProvider | null;
}): Promise<
  { ok: true; signedIn: SignedIn } | { ok: false; error: SignInError }
> {
  const code = signInCodeSchema.safeParse(input.code);
  if (!code.success) return { ok: false, error: "code_invalid" };
  const provider =
    input.provider === undefined ? authProvider() : input.provider;
  if (!provider) return { ok: false, error: "unavailable" };
  const within = await withinRateLimit(
    hmacKey("signinverify", normalizeEmail(input.email)),
    LIMITS.verifyByEmail.windowSeconds,
    LIMITS.verifyByEmail.max,
  );
  if (!within) return { ok: false, error: "rate_limited" };
  const verified = await provider.verifyCode(input.email, code.data);
  if (!verified.ok) {
    log.info("auth.code_rejected", { code: verified.code });
    return {
      ok: false,
      error:
        verified.code === "expired_code"
          ? "code_expired"
          : verified.code === "rate_limited"
            ? "rate_limited"
            : verified.code === "provider_error"
              ? "unavailable"
              : "code_invalid",
    };
  }
  // The identity and email come from the provider's verified session, not the form.
  const { user } = verified.session;
  const account = await ensureAccount({
    subject: user.id,
    email: user.email,
    locale: input.locale,
    welcome: { origin: input.origin },
  });
  log.info("auth.signed_in", {
    userId: account.userId,
    created: account.created,
  });
  if (account.created)
    await trackEvent(account.organizationId, "account.registration.completed");
  await trackEvent(account.organizationId, "account.authentication.completed");
  // Reports that finished before the account existed get their email now (once each).
  const reportReady = await queueReportReadyEmails(
    account.organizationId,
    input.origin,
  );
  const notifyEventIds = [
    ...(account.welcomeEventId ? [account.welcomeEventId] : []),
    ...reportReady,
  ];
  return {
    ok: true,
    signedIn: { session: verified.session, ...account, notifyEventIds },
  };
}

export type Account = {
  userId: string;
  organizationId: string;
  email: string;
  locale: "en" | "es";
};

/** The signed-in account for this request, or what the page should do instead. */
export async function currentAccount(tokens: {
  access: string | undefined;
  refresh: string | undefined;
  provider?: AuthProvider | null;
}): Promise<
  { state: "signed_in"; account: Account } | { state: "refresh" | "signed_out" }
> {
  const provider =
    tokens.provider === undefined ? authProvider() : tokens.provider;
  if (!provider) return { state: "signed_out" };
  if (tokens.access) {
    const user = await provider.getUser(tokens.access);
    if (user.ok) {
      const account = await resolveAccount(user.user.id);
      return account
        ? { state: "signed_in", account }
        : { state: "signed_out" };
    }
    if (user.code === "provider_error") log.warn("auth.user_check_failed", {});
  }
  return tokens.refresh ? { state: "refresh" } : { state: "signed_out" };
}

export async function refreshSession(
  refreshToken: string | undefined,
  provider: AuthProvider | null = authProvider(),
): Promise<AuthSession | null> {
  if (!refreshToken || !provider) return null;
  const r = await provider.refresh(refreshToken);
  return r.ok ? r.session : null;
}

export async function signOut(
  accessToken: string | undefined,
  provider: AuthProvider | null = authProvider(),
  scope: "local" | "global" = "local",
): Promise<void> {
  if (accessToken && provider)
    await provider.signOut(accessToken, scope).catch(() => undefined);
  log.info("auth.signed_out", { scope });
}
