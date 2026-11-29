import { findIntakeSession } from "@/server/intake/store";
import { sha256Hex } from "@/server/security/crypto";

export type IntakeStatus =
  { state: "missing" | "expired" } | { state: "active"; step: string };

/** Resolves the visitor's intake session from the opaque cookie token. Returns no personal data. */
export async function getIntakeStatus(
  token: string | undefined,
  now = new Date(),
): Promise<IntakeStatus> {
  if (!token || token.length > 200) return { state: "missing" };
  const session = await findIntakeSession(sha256Hex(token));
  if (!session) return { state: "missing" };
  if (session.status === "expired" || session.expiresAt <= now)
    return { state: "expired" };
  return { state: "active", step: session.step };
}
