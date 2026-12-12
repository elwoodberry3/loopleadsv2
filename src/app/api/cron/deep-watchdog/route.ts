import { verifyCronAuthorization } from "@/use-cases/outbox/cron";
import { runDeepWatchdog } from "@/use-cases/scan/deep-watchdog";

export const maxDuration = 120;

/** Vercel Cron, hourly (S5): restarts stalled paid deep scans and issues 24-hour refunds. */
export async function GET(request: Request) {
  const auth = verifyCronAuthorization(request.headers.get("authorization"));
  if (auth.status !== 200)
    return Response.json(auth.body, { status: auth.status });
  return Response.json(await runDeepWatchdog());
}
