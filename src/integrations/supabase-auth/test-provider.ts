import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { AuthProvider, AuthSession } from "./client";

/**
 * Test sign-in for automated tests only (AUTH_TEST_MODE). Accepts the fixed code 000000
 * and issues HMAC-signed tokens. Startup refuses it on any Vercel deployment.
 */
export const TEST_SIGN_IN_CODE = "000000";

export function createTestAuth(
  secret: string,
  now: () => number = Date.now,
): AuthProvider {
  const sign = (kind: "a" | "r", sub: string, email: string, ttl: number) => {
    const body = Buffer.from(
      JSON.stringify({
        k: kind,
        sub,
        email,
        exp: Math.floor(now() / 1000) + ttl,
      }),
    ).toString("base64url");
    const mac = createHmac("sha256", secret).update(body).digest("base64url");
    return `test.${body}.${mac}`;
  };
  const read = (token: string, kind: "a" | "r") => {
    const [prefix, body, mac] = token.split(".");
    if (prefix !== "test" || !body || !mac) return null;
    const want = createHmac("sha256", secret).update(body).digest("base64url");
    if (
      want.length !== mac.length ||
      !timingSafeEqual(Buffer.from(want), Buffer.from(mac))
    )
      return null;
    const v = JSON.parse(Buffer.from(body, "base64url").toString()) as {
      k: string;
      sub: string;
      email: string;
      exp: number;
    };
    return v.k === kind && v.exp > now() / 1000 ? v : null;
  };
  const subjectFor = (email: string) =>
    `test-${createHmac("sha256", secret).update(email.trim().toLowerCase()).digest("hex").slice(0, 32)}`;
  const session = (sub: string, email: string): AuthSession => ({
    accessToken: sign("a", sub, email, 3600),
    refreshToken: sign("r", sub, email, 30 * 86400),
    expiresIn: 3600,
    user: { id: sub, email },
  });
  return {
    async sendCode() {
      return { ok: true };
    },
    async verifyCode(email, code) {
      if (code !== TEST_SIGN_IN_CODE)
        return { ok: false, code: "invalid_code" };
      return { ok: true, session: session(subjectFor(email), email.trim()) };
    },
    async getUser(accessToken) {
      const v = read(accessToken, "a");
      return v
        ? { ok: true, user: { id: v.sub, email: v.email } }
        : { ok: false, code: "invalid_session" };
    },
    async refresh(refreshToken) {
      const v = read(refreshToken, "r");
      return v
        ? { ok: true, session: session(v.sub, v.email) }
        : { ok: false, code: "invalid_session" };
    },
    async signOut() {},
  };
}
