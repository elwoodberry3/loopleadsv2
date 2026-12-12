/** Private file storage for report PDFs (ADR-0010). Two implementations: Supabase, test. */
export type StorageResult<T> =
  ({ ok: true } & T) | { ok: false; retryable: boolean; code: string };

export type FileStorage = {
  /** Writes (or overwrites) one private object. */
  upload(
    path: string,
    bytes: Uint8Array,
    contentType: string,
  ): Promise<StorageResult<object>>;
  /** A short-lived link that downloads the object under `filename`. */
  signedDownloadUrl(
    path: string,
    expiresInSeconds: number,
    filename: string,
  ): Promise<StorageResult<{ url: string }>>;
};

/** Object paths are ids only; refuse anything else before it reaches a URL. */
export function assertObjectPath(path: string): void {
  if (!/^org\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/[a-z]{2}-v\d+\.pdf$/.test(path))
    throw new Error("invalid storage path");
}

export function assertFilename(filename: string): void {
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(filename))
    throw new Error("invalid download filename");
}
