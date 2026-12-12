import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { assertFilename, assertObjectPath, type FileStorage } from "./types";

/** Where test-mode files live. Each e2e/dev server writes under its own folder. */
export function testStorageDir(env = process.env): string {
  return join(tmpdir(), "loopleads-test-storage", env.NEXT_DIST_DIR || ".next");
}

export type TestLink = { path: string; filename: string; exp: number };

/**
 * Files on local disk, for automated tests only (STORAGE_TEST_MODE, refused on Vercel).
 * "Signed" links point at /api/test-storage, which checks the signature and expiry.
 */
export function createTestStorage(opts: {
  dir: string;
  origin: string;
  sign: (link: TestLink) => string;
  now?: () => number;
}): FileStorage {
  const now = opts.now ?? Date.now;
  return {
    async upload(path, bytes) {
      assertObjectPath(path);
      const file = join(opts.dir, path);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, bytes);
      return { ok: true };
    },
    async signedDownloadUrl(path, expiresInSeconds, filename) {
      assertObjectPath(path);
      assertFilename(filename);
      const token = opts.sign({
        path,
        filename,
        exp: now() + expiresInSeconds * 1000,
      });
      const url = new URL("/api/test-storage", opts.origin);
      url.searchParams.set("t", token);
      return { ok: true, url: url.toString() };
    },
  };
}

export async function readTestFile(
  dir: string,
  path: string,
): Promise<Uint8Array | null> {
  assertObjectPath(path);
  return readFile(join(dir, path)).catch(() => null);
}
