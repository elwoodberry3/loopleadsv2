import "server-only";
import { z } from "zod";
import {
  safeEqual,
  signValue,
  verifySignedValue,
} from "@/server/security/crypto";

/** Header that carries the print token from the PDF worker to the print page. */
export const PRINT_TOKEN_HEADER = "x-ll-print";

const PRINT_TTL_MS = 2 * 60_000;
const JOB_TTL_MS = 5 * 60_000;

const printTokenSchema = z.object({
  k: z.literal("print"),
  f: z.uuid(),
  o: z.uuid(),
  e: z.number().int(),
});
const jobTokenSchema = z.object({
  k: z.literal("pdfjob"),
  e: z.number().int(),
});

/** Lets the print page show one report file, for two minutes, to the worker only. */
export function printToken(
  file: { id: string; organizationId: string },
  now = Date.now(),
): string {
  return signValue({
    k: "print",
    f: file.id,
    o: file.organizationId,
    e: now + PRINT_TTL_MS,
  });
}

/** The organization and file a print token is for, or null (missing, forged, expired, or another file). */
export function verifyPrintToken(
  token: string | null | undefined,
  fileId: string,
  now = Date.now(),
): { organizationId: string } | null {
  const parsed = printTokenSchema.safeParse(verifySignedValue(token));
  if (!parsed.success) return null;
  const { f, o, e } = parsed.data;
  if (e < now || !safeEqual(f, fileId)) return null;
  return { organizationId: o };
}

/** Authorizes a call to the PDF job route (from the app itself). */
export function jobAuthorization(now = Date.now()): string {
  return `Bearer ${signValue({ k: "pdfjob", e: now + JOB_TTL_MS })}`;
}

export function verifyJobAuthorization(
  header: string | null,
  now = Date.now(),
): boolean {
  if (!header?.startsWith("Bearer ")) return false;
  const parsed = jobTokenSchema.safeParse(
    verifySignedValue(header.slice("Bearer ".length)),
  );
  return parsed.success && parsed.data.e >= now;
}
