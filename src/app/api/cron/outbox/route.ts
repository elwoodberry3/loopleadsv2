import { after } from "next/server";
import { runOutboxCron } from "@/use-cases/outbox/cron";
import { requestPdfJobs } from "@/use-cases/reports/pdf-request";

/**
 * Vercel Cron sweep for the integration outbox (daily on the Hobby plan; see vercel.json).
 * It also asks the PDF job route to pick up any report PDF still waiting.
 */
export async function GET(request: Request) {
  const result = await runOutboxCron(request.headers.get("authorization"));
  if (result.status === 200) after(() => requestPdfJobs());
  return Response.json(result.body, { status: result.status });
}
