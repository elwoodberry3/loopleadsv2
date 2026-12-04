import { runOutboxCron } from "@/use-cases/outbox/cron";

/** Vercel Cron sweep for the integration outbox (daily on the Hobby plan; see vercel.json). */
export async function GET(request: Request) {
  const result = await runOutboxCron(request.headers.get("authorization"));
  return Response.json(result.body, { status: result.status });
}
