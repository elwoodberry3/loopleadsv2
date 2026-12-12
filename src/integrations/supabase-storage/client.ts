import "server-only";
import { z } from "zod";
import {
  assertFilename,
  assertObjectPath,
  type FileStorage,
  type StorageResult,
} from "./types";

const signedSchema = z.object({ signedURL: z.string().startsWith("/") });

/**
 * Supabase Storage over its REST API, server-side only. The secret key goes in the
 * `apikey` header (new sb_secret_ keys are not JWTs); a legacy service_role JWT also goes
 * in Authorization. The key never leaves the server and is never logged.
 */
export function createSupabaseStorage(opts: {
  url: string;
  secretKey: string;
  bucket: string;
  fetch?: typeof fetch;
}): FileStorage {
  const doFetch = opts.fetch ?? fetch;
  const base = `${opts.url}/storage/v1`;
  const auth: Record<string, string> = { apikey: opts.secretKey };
  if (opts.secretKey.startsWith("eyJ"))
    auth.authorization = `Bearer ${opts.secretKey}`;

  function failure(status: number): {
    ok: false;
    retryable: boolean;
    code: string;
  } {
    return {
      ok: false,
      retryable: status === 429 || status >= 500,
      code: `storage_${status}`,
    };
  }

  return {
    async upload(path, bytes, contentType): Promise<StorageResult<object>> {
      assertObjectPath(path);
      let res: Response;
      try {
        res = await doFetch(`${base}/object/${opts.bucket}/${path}`, {
          method: "POST",
          headers: {
            ...auth,
            "content-type": contentType,
            "x-upsert": "true",
            "cache-control": "private, max-age=0",
          },
          body: Buffer.from(bytes),
          signal: AbortSignal.timeout(30_000),
        });
      } catch {
        return { ok: false, retryable: true, code: "storage_unreachable" };
      }
      await res.body?.cancel().catch(() => undefined);
      return res.ok ? { ok: true } : failure(res.status);
    },

    async signedDownloadUrl(
      path,
      expiresInSeconds,
      filename,
    ): Promise<StorageResult<{ url: string }>> {
      assertObjectPath(path);
      assertFilename(filename);
      let res: Response;
      try {
        res = await doFetch(`${base}/object/sign/${opts.bucket}/${path}`, {
          method: "POST",
          headers: { ...auth, "content-type": "application/json" },
          body: JSON.stringify({ expiresIn: expiresInSeconds }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        return { ok: false, retryable: true, code: "storage_unreachable" };
      }
      const body: unknown = await res.json().catch(() => null);
      if (!res.ok) return failure(res.status);
      const signed = signedSchema.safeParse(body);
      if (!signed.success)
        return {
          ok: false,
          retryable: false,
          code: "storage_invalid_response",
        };
      const url = new URL(`${base}${signed.data.signedURL}`);
      url.searchParams.set("download", filename);
      return { ok: true, url: url.toString() };
    },
  };
}
