import { randomUUID } from "node:crypto";
import { vi } from "vitest";
import type {
  HubSpotClient,
  UpsertResult,
} from "@/integrations/hubspot/client";
import { signValue } from "@/server/security/crypto";
import {
  submitLead,
  type SubmitLeadContext,
} from "@/use-cases/intake/submit-lead";

export const uniqueEmail = (tag: string) =>
  `${tag}-${randomUUID()}@example.test`;

/** Signed form timestamp as the proxy sets it, `msAgo` before now. */
export const issuedAgo = (msAgo: number) =>
  signValue({ t: Date.now() - msAgo });

export function touchCookie(params: Record<string, string>) {
  return signValue({
    params,
    landingPath: "/",
    referrerHost: "www.google.com",
    capturedAt: new Date().toISOString(),
  });
}

export function submit(
  form: Record<string, string | undefined>,
  ctx: Partial<SubmitLeadContext> = {},
) {
  return submitLead(form, {
    ip: ctx.ip ?? null,
    locale: ctx.locale ?? "en",
    cookies: { formIssuedAt: issuedAgo(5_000), ...ctx.cookies },
    ...(ctx.now ? { now: ctx.now } : {}),
    ...(ctx.channel ? { channel: ctx.channel } : {}),
  });
}

export function fakeHubSpot(
  result: UpsertResult | (() => Promise<UpsertResult>),
) {
  const upsertContactByEmail = vi.fn<HubSpotClient["upsertContactByEmail"]>(
    typeof result === "function" ? result : async () => result,
  );
  return {
    client: { upsertContactByEmail } satisfies HubSpotClient,
    upsertContactByEmail,
  };
}

/** Captures everything the structured logger writes while `fn` runs. */
export async function captureLogs<T>(
  fn: () => Promise<T>,
): Promise<{ result: T; output: string }> {
  const lines: string[] = [];
  const spies = (["info", "warn", "error", "log"] as const).map((m) =>
    vi.spyOn(console, m).mockImplementation((...args: unknown[]) => {
      lines.push(args.map(String).join(" "));
    }),
  );
  try {
    const result = await fn();
    return { result, output: lines.join("\n") };
  } finally {
    for (const s of spies) s.mockRestore();
  }
}

/** A random 5-digit ZIP, so each test's business is distinct for the monthly free limit. */
export const uniqueZip = () =>
  String(10000 + Math.floor(Math.random() * 89999)).padStart(5, "0");
