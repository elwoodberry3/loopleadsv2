import { testStorageFile } from "@/use-cases/reports/pdf-storage";

/**
 * Serves test-mode files for signed, unexpired links (automated tests only). Does not
 * exist on any Vercel deployment: STORAGE_TEST_MODE is ignored there and refused at start.
 */
export async function GET(request: Request): Promise<Response> {
  const file = await testStorageFile(
    new URL(request.url).searchParams.get("t"),
  );
  if (!file) return new Response(null, { status: 404 });
  return new Response(Buffer.from(file.bytes), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${file.filename}"`,
      "cache-control": "no-store",
    },
  });
}
