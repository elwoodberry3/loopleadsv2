import { after } from "next/server";
import { z } from "zod";
import { processDeepRuns } from "@/use-cases/scan/deep";
import { deepProvidersFor } from "@/use-cases/scan/deep-providers";
import { verifyDeepJobAuthorization } from "@/use-cases/scan/deep-tokens";

// One claim of a deep scan (S4): up to 24 AI answers, then the route calls itself again.
export const maxDuration = 300;

const bodySchema = z.object({ ids: z.array(z.uuid()).max(20) });

/** Moves started deep scans one step. Called by the app itself with a short-lived token. */
export async function POST(request: Request): Promise<Response> {
  if (!verifyDeepJobAuthorization(request.headers.get("authorization")))
    return Response.json({ error: "unauthorized" }, { status: 401 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  const ids =
    parsed.success && parsed.data.ids.length ? parsed.data.ids : undefined;
  after(() => processDeepRuns(deepProvidersFor, { ids }).then(() => undefined));
  return Response.json({ accepted: true }, { status: 202 });
}
