import { z } from "zod";

/** Pages a visitor may be sent back to after sign-in. Anything else goes to the account. */
export const RETURN_PATHS = [
  "/account",
  "/account/reports",
  "/account/settings",
  "/check",
] as const;
const REPORT_PATH =
  /^\/account\/reports\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export type ReturnPath =
  (typeof RETURN_PATHS)[number] | `/account/reports/${string}`;

export function parseReturnPath(value: unknown): ReturnPath {
  if (RETURN_PATHS.includes(value as (typeof RETURN_PATHS)[number]))
    return value as ReturnPath;
  if (typeof value === "string" && REPORT_PATH.test(value))
    return value as ReturnPath;
  return "/account";
}

export const reportPath = (reportRequestId: string): ReturnPath =>
  `/account/reports/${reportRequestId}`;

export const SIGN_IN_FIELDS = {
  email: "email",
  code: "code",
  honeypot: "company_fax",
  next: "next",
} as const;

export const signInEmailSchema = z.string().trim().max(254).pipe(z.email());
export const signInCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/);

export const SIGN_IN_ERRORS = [
  "email_invalid",
  "code_invalid",
  "code_expired",
  "rate_limited",
  "unavailable",
  "expired_request",
] as const;
export type SignInError = (typeof SIGN_IN_ERRORS)[number];

export function parseSignInError(value: unknown): SignInError | null {
  return SIGN_IN_ERRORS.includes(value as SignInError)
    ? (value as SignInError)
    : null;
}

/** "j•••@example.com": enough to recognise the address on screen, never in a URL. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "•••";
  return `${email[0]}•••${email.slice(at)}`;
}
