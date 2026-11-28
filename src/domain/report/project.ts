import {
  freeReportProjectionSchema,
  premiumReportProjectionSchema,
  type FreeReportProjection,
  type PremiumReportProjection,
  type ReportSnapshot,
} from "@/contracts/report-snapshot";

/**
 * Builds the free projection from an explicit allowlist. Fields are copied in, never
 * deleted from a copy, so a field added to the snapshot later is excluded by default.
 * The strict schema parse fails closed if any nested object carries an unknown key.
 */
export function toFreeProjection(
  snapshot: ReportSnapshot,
): FreeReportProjection {
  return freeReportProjectionSchema.parse({
    projection: "free",
    schemaVersion: snapshot.schemaVersion,
    dataMode: snapshot.dataMode,
    metadata: snapshot.metadata,
    subject: snapshot.subject,
    scope: snapshot.scope,
    methodology: snapshot.methodology,
    score: snapshot.score,
    visibility: snapshot.visibility,
    reviews: snapshot.reviews,
    reviewAnalysis: snapshot.reviewAnalysis,
    engineBreakdown: snapshot.engineBreakdown,
    representativeAnswer: snapshot.representativeAnswer,
    leaderboard: snapshot.leaderboard,
    comparativeSignals: snapshot.comparativeSignals,
    gaps: snapshot.gaps,
    premiumPreviews: snapshot.premiumPreviews,
    limitations: snapshot.limitations,
  });
}

/** Full projection for an entitled viewer. Entitlement checks happen in the caller (Phase 4). */
export function toPremiumProjection(
  snapshot: ReportSnapshot,
): PremiumReportProjection {
  return premiumReportProjectionSchema.parse({
    ...snapshot,
    projection: "premium",
  });
}
