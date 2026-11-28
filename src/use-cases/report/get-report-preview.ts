import type { FreeReportProjection } from "@/contracts/report-snapshot";
import { toFreeProjection } from "@/domain/report/project";
import { loadFixtureSnapshot } from "@/server/dev/fixture-snapshot";

/** Dev preview: the free projection of the demonstration fixture. */
export function getFixtureReportPreview(): FreeReportProjection {
  return toFreeProjection(loadFixtureSnapshot());
}
