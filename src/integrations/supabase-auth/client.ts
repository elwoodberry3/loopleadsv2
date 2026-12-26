import "server-only";
import { z } from "zod";

/**
 * Supabase Auth (GoTrue) over its REST API, called only from our server (ADR-0010):
 * one-time email codes, sessions, refresh and sign-out. Responses are validated; tokens
 * never leave the server except as httpOnly cookies set by the caller.
 */
export type AuthSession = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: { id: string; email: string };
};

export type AuthFailure =
  | "invalid_code"
  | "expired_code"
  | "rate_limited"
  | "invalid_session"
  | "provider_error";

export type AuthProvider = {
  sendCode(email: string): Promise<
    | { ok: true }
    | {
        ok: false;
        code: AuthFailure;
        /** Supabase's own status and error code, for logs (never personal data). */
        provider?: { status: number | null; code: string | null };
      }
  >;
  verifyCode(
    email: string,
    code: string,
  ): Promise<
    { ok: true; session: AuthSession } | { ok: false; code: AuthFailure }
  >;
  getUser(
    accessToken: string,
  ): Promise<
    | { ok: true; user: { id: string; email: string } }
    | { ok: false; code: AuthFailure }
  >;
  refresh(
    refreshToken: string,
  ): Promise<
    { ok: true; session: AuthSession } | { ok: false; code: AuthFailure }
  >;
  /** "global" ends every session of the user (all devices), "local" only this one. */
  signOut(accessToken: string, scope?: "local" | "global"): Promise<void>;
};

const userSchema = z.object({
  id: z.string().min(1),
  email: z.string().min(3),
});
const sessionSchema = z.object({
  access_token: z.string().min(10),
  refresh_token: z.string().min(4),
  expires_in: z.number().int().positive(),
  user: userSchema,
});
const errorSchema = z
  .object({
    error_code: z.string().optional(),
    code: z.union([z.string(), z.number()]).optional(),
    error: z.string().optional(),
  })
  .loose();

function toSession(raw: unknown): AuthSession | null {
  const s = sessionSchema.safeParse(raw);
  if (!s.success) return null;
  return {
    accessToken: s.data.access_token,
    refreshToken: s.data.refresh_token,
    expiresIn: s.data.expires_in,
    user: { id: s.data.user.id, email: s.data.user.email },
  };
}

/** Supabase's machine error code (e.g. "signup_disabled"), safe to log; null if none. */
function providerCodeOf(body: unknown): string | null {
  const e = errorSchema.safeParse(body);
  if (!e.success) return null;
  const raw = String(e.data.error_code ?? e.data.code ?? e.data.error ?? "");
  return /^[a-z0-9_]{1,64}$/i.test(raw) ? raw : null;
}

function failureOf(status: number, body: unknown): AuthFailure {
  const e = errorSchema.safeParse(body);
  const code = e.success
    ? String(e.data.error_code ?? e.data.code ?? e.data.error ?? "")
    : "";
  if (status === 429 || code.includes("rate_limit")) return "rate_limited";
  if (code === "otp_expired") return "expired_code";
  if (status === 401 || status === 403 || status === 400 || status === 422) {
    return code.includes("otp") ||
      code === "invalid_grant" ||
      code === "validation_failed"
      ? "invalid_code"
      : "invalid_session";
  }
  return "provider_error";
}

export function createSupabaseAuth(opts: {
  url: string;
  publishableKey: string;
  fetch?: typeof fetch;
}): AuthProvider {
  const doFetch = opts.fetch ?? fetch;
  const base = `${opts.url.replace(/\/$/, "")}/auth/v1`;
  const call = async (
    path: string,
    init: { method: string; body?: unknown; token?: string },
  ): Promise<{ status: number; body: unknown } | null> => {
    try {
      const res = await doFetch(`${base}${path}`, {
        method: init.method,
        headers: {
          apikey: opts.publishableKey,
          "content-type": "application/json",
          ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: AbortSignal.timeout(10_000),
      });
      return { status: res.status, body: await res.json().catch(() => null) };
    } catch {
      return null;
    }
  };

  return {
    async sendCode(email) {
      const r = await call("/otp", {
        method: "POST",
        body: { email, create_user: true },
      });
      if (!r)
        return {
          ok: false,
          code: "provider_error",
          provider: { status: null, code: "unreachable" },
        };
      return r.status === 200
        ? { ok: true }
        : {
            ok: false,
            code: failureOf(r.status, r.body),
            provider: { status: r.status, code: providerCodeOf(r.body) },
          };
    },
    async verifyCode(email, code) {
      const r = await call("/verify", {
        method: "POST",
        body: { type: "email", email, token: code },
      });
      if (!r) return { ok: false, code: "provider_error" };
      if (r.status !== 200)
        return { ok: false, code: failureOf(r.status, r.body) };
      const session = toSession(r.body);
      return session
        ? { ok: true, session }
        : { ok: false, code: "provider_error" };
    },
    async getUser(accessToken) {
      const r = await call("/user", { method: "GET", token: accessToken });
      if (!r) return { ok: false, code: "provider_error" };
      if (r.status !== 200)
        return { ok: false, code: failureOf(r.status, r.body) };
      const u = userSchema.safeParse(r.body);
      return u.success
        ? { ok: true, user: { id: u.data.id, email: u.data.email } }
        : { ok: false, code: "provider_error" };
    },
    async refresh(refreshToken) {
      const r = await call("/token?grant_type=refresh_token", {
        method: "POST",
        body: { refresh_token: refreshToken },
      });
      if (!r) return { ok: false, code: "provider_error" };
      if (r.status !== 200)
        return { ok: false, code: failureOf(r.status, r.body) };
      const session = toSession(r.body);
      return session
        ? { ok: true, session }
        : { ok: false, code: "provider_error" };
    },
    async signOut(accessToken, scope = "local") {
      await call(`/logout?scope=${scope}`, {
        method: "POST",
        token: accessToken,
      });
    },
  };
}
