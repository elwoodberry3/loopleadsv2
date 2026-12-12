import "server-only";
import type { BaselineReport } from "@/contracts/baseline-report";
import type { DeepReport } from "@/contracts/deep-report";
import type { Locale } from "@/contracts/locale";
import { loadPrintReport } from "@/server/reports/file-store";
import { verifyPrintToken } from "./pdf-tokens";

export { PRINT_TOKEN_HEADER } from "./pdf-tokens";

/**
 * The snapshot behind one report file, for the print page. Needs a valid print token for
 * this file, a file the worker holds right now, and the file's own language; anything
 * else is null ("not found").
 */
export async function printableReport(
  token: string | null,
  fileId: string,
  locale: string,
): Promise<{ report: BaselineReport | DeepReport; locale: Locale } | null> {
  const grant = verifyPrintToken(token, fileId);
  if (!grant) return null;
  const print = await loadPrintReport(grant.organizationId, fileId);
  return print && print.locale === locale ? print : null;
}
