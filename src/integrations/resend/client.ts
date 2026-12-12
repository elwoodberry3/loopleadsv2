import "server-only";
import { z } from "zod";

/** Resend transactional email. Idempotency keys stop duplicate sends on retries. */
export type ResendResult =
  | { ok: true; id: string }
  | { ok: false; retryable: boolean; code: string; detail?: string };

const sentSchema = z.object({ id: z.string().min(1) });
const errorSchema = z
  .object({ name: z.string().optional(), message: z.string().optional() })
  .loose();

export function createResendClient(opts: {
  apiKey: string;
  fetch?: typeof fetch;
}) {
  const doFetch = opts.fetch ?? fetch;
  return {
    async send(email: {
      from: string;
      to: string;
      subject: string;
      html: string;
      text: string;
      idempotencyKey: string;
    }): Promise<ResendResult> {
      let res: Response;
      try {
        res = await doFetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            authorization: `Bearer ${opts.apiKey}`,
            "content-type": "application/json",
            "idempotency-key": email.idempotencyKey,
          },
          body: JSON.stringify({
            from: email.from,
            to: [email.to],
            subject: email.subject,
            html: email.html,
            text: email.text,
          }),
          signal: AbortSignal.timeout(15_000),
        });
      } catch {
        return { ok: false, retryable: true, code: "resend_unreachable" };
      }
      const body: unknown = await res.json().catch(() => null);
      if (res.ok) {
        const sent = sentSchema.safeParse(body);
        return sent.success
          ? { ok: true, id: sent.data.id }
          : { ok: false, retryable: false, code: "resend_invalid_response" };
      }
      const e = errorSchema.safeParse(body);
      return {
        ok: false,
        retryable: res.status === 429 || res.status >= 500,
        code: `resend_${res.status}`,
        detail: e.success
          ? [e.data.name, e.data.message]
              .filter(Boolean)
              .join(": ")
              .slice(0, 300)
          : undefined,
      };
    },
  };
}

export type ResendClient = ReturnType<typeof createResendClient>;
