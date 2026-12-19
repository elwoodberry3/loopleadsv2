import { verifyCronAuthorization } from "@/use-cases/outbox/cron";
import { runRetention } from "@/use-cases/retention";

/** Daily retention job (S8). Dry run unless RETENTION_ENABLED=true. */
export async function GET(request: Request) {
  const auth = verifyCronAuthorization(request.headers.get("authorization"));
  if (auth.status !== 200)
    return Response.json(auth.body, { status: auth.status });
  return Response.json(await runRetention());
}
