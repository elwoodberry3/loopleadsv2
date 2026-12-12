import type { PdfRenderer } from "@/integrations/pdf/chromium";
import type { FileStorage } from "@/integrations/supabase-storage/types";
import type { PdfDeps } from "@/use-cases/reports/pdf";

export const FAKE_PDF = new TextEncoder().encode(
  "%PDF-1.7\n% fake report\n%%EOF",
);

/** A renderer and storage that never start a browser or call Supabase. */
export function fakePdfDeps(
  render: PdfRenderer = async () => ({ ok: true, bytes: FAKE_PDF }),
) {
  const files = new Map<string, Uint8Array>();
  const calls: Parameters<PdfRenderer>[0][] = [];
  const storage: FileStorage = {
    async upload(path, bytes) {
      files.set(path, bytes);
      return { ok: true };
    },
    async signedDownloadUrl(path, seconds, filename) {
      return {
        ok: true,
        url: `https://storage.test/${path}?expires=${seconds}&download=${filename}`,
      };
    },
  };
  const deps: PdfDeps = {
    storage,
    renderer: async (input) => {
      calls.push(input);
      return render(input);
    },
  };
  return { deps, files, calls };
}
