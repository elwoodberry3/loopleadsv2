import {
  classifyHttpStatus,
  type DeliveryFailure,
} from "@/domain/outbox/retry-policy";
import { batchUpsertResponseSchema, errorResponseSchema } from "./schemas";

export type UpsertResult =
  { ok: true; contactId: string | null } | ({ ok: false } & DeliveryFailure);

export interface HubSpotClient {
  /** Creates or updates one contact matched by email. */
  upsertContactByEmail(
    email: string,
    properties: Record<string, string>,
  ): Promise<UpsertResult>;
}

type Options = {
  accessToken: string;
  fetch?: typeof fetch;
  baseUrl?: string;
  timeoutMs?: number;
};

const UPSERT_PATH = "/crm/v3/objects/contacts/batch/upsert";

/** Auth: a HubSpot Service Key (Bearer token) with crm.objects.contacts.write. */
export function createHubSpotClient(options: Options): HubSpotClient {
  const doFetch = options.fetch ?? fetch;
  const baseUrl = options.baseUrl ?? "https://api.hubapi.com";
  const timeoutMs = options.timeoutMs ?? 10_000;

  return {
    async upsertContactByEmail(email, properties) {
      let response: Response;
      try {
        response = await doFetch(`${baseUrl}${UPSERT_PATH}`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${options.accessToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            inputs: [{ id: email, idProperty: "email", properties }],
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        const timedOut =
          error instanceof Error && error.name === "TimeoutError";
        return {
          ok: false,
          retryable: true,
          code: timedOut ? "timeout" : "network",
        };
      }

      const body: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        const parsed = errorResponseSchema.safeParse(body);
        const failure = classifyHttpStatus(response.status);
        const category = parsed.success
          ? (parsed.data.category ?? parsed.data.errorType)
          : undefined;
        return {
          ok: false,
          ...failure,
          code: category ? `${failure.code}_${category}` : failure.code,
        };
      }

      const parsed = batchUpsertResponseSchema.safeParse(body);
      if (!parsed.success)
        return { ok: false, retryable: false, code: "invalid_response" };
      if (
        (parsed.data.numErrors ?? 0) > 0 ||
        (parsed.data.errors?.length ?? 0) > 0
      ) {
        const category = parsed.data.errors?.[0]?.category ?? "unknown";
        return { ok: false, retryable: false, code: `batch_error_${category}` };
      }
      return { ok: true, contactId: parsed.data.results?.[0]?.id ?? null };
    },
  };
}
