import { after } from "next/server";
import { z } from "zod";
import { processReportFiles } from "@/use-cases/reports/pdf";
import { verifyJobAuthorization } from "@/use-cases/reports/pdf-tokens";

// The headless browser runs here only (S3), in its own function, after the response.
export const maxDuration = 120;

const bodySchema = z.object({ ids: z.array(z.uuid()).max(20) });

/** Renders due report PDFs. Called by the app itself with a short-lived signed token. */
export async function POST(request: Request): Promise<Response> {
  if (!verifyJobAuthorization(request.headers.get("authorization")))
    return Response.json({ error: "unauthorized" }, { status: 401 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  const ids =
    parsed.success && parsed.data.ids.length ? parsed.data.ids : undefined;
  after(() => processReportFiles({ ids }).then(() => undefined));
  return Response.json({ accepted: true }, { status: 202 });
}
