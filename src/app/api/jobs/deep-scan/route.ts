import { after } from "next/server";
import { z } from "zod";
import { processDeepRuns } from "@/use-cases/scan/deep";
import { deepProvidersFor } from "@/use-cases/scan/deep-providers";
import { requestDeepJobs } from "@/use-cases/scan/deep-request";
import { verifyDeepJobAuthorization } from "@/use-cases/scan/deep-tokens";

// A deep scan (S4) runs claim after claim inside one call (about 15 minutes in all). Only
// if time runs out does the route ask for one more call, never a chain per claim.
export const maxDuration = 800;
const RUN_FOR_MS = 760_000;

const bodySchema = z.object({ ids: z.array(z.uuid()).max(20) });

/** Moves started deep scans one step. Called by the app itself with a short-lived token. */
export async function POST(request: Request): Promise<Response> {
  if (!verifyDeepJobAuthorization(request.headers.get("authorization")))
    return Response.json({ error: "unauthorized" }, { status: 401 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  const ids =
    parsed.success && parsed.data.ids.length ? parsed.data.ids : undefined;
  const untilMs = Date.now() + RUN_FOR_MS;
  after(async () => {
    const r = await processDeepRuns(deepProvidersFor, { ids, untilMs });
    if (r.more) await requestDeepJobs(ids ?? []);
  });
  return Response.json({ accepted: true }, { status: 202 });
}
