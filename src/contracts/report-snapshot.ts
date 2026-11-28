import { z } from "zod";

/**
 * Report snapshot contract, schema version 1.
 *
 * A snapshot is the immutable, canonical record of one report. Web and PDF render
 * from projections of it (see src/domain/report/project.ts).
 *
 * Free vs premium split: PROPOSED. Everything premium lives only under `premium`,
 * so the free projection can be built from an allowlist. The entitlement matrix
 * (D12–D14) is OPEN; move fields between sections only when it is approved.
 */

export const SCHEMA_VERSION = 1 as const;

export const evidenceSchema = z.enum(["OBSERVED", "ESTIMATED", "UNAVAILABLE"]);
export type Evidence = z.infer<typeof evidenceSchema>;

export const dataModeSchema = z.enum(["fixture", "live"]);

const timestamp = z.iso.datetime({ offset: true });
const text = z.string().trim().min(1);
const id = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase kebab-case ids");

/** The fields the evidence rule inspects. */
type MetricEvidenceFields = {
  value: unknown;
  evidence: Evidence;
  unavailableReason?: string | undefined;
};

/**
 * Unknown is never stored as 0:
 * - value === null  ⇔ evidence === "UNAVAILABLE", and unavailableReason is required.
 * - a non-null value carries no unavailableReason.
 */
function checkEvidence(m: MetricEvidenceFields, ctx: z.RefinementCtx) {
  if (m.value === null) {
    if (m.evidence !== "UNAVAILABLE") {
      ctx.addIssue({
        code: "custom",
        path: ["evidence"],
        message: "A null value must have evidence UNAVAILABLE.",
      });
    }
    if (m.unavailableReason === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["unavailableReason"],
        message: "A null value must explain why it is unavailable.",
      });
    }
    return;
  }
  if (m.evidence === "UNAVAILABLE") {
    ctx.addIssue({
      code: "custom",
      path: ["value"],
      message:
        "UNAVAILABLE evidence must have a null value, never a placeholder.",
    });
  }
  if (m.unavailableReason !== undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["unavailableReason"],
      message: "Only unavailable metrics carry an unavailableReason.",
    });
  }
}

/** A measured value plus its evidence label, source and timestamp. */
export function metric<T extends z.ZodType>(valueSchema: T) {
  return (
    z
      .strictObject({
        value: valueSchema.nullable(),
        evidence: evidenceSchema,
        unavailableReason: text.optional(),
        source: text,
        observedAt: timestamp,
      })
      // While T is still generic, Zod's inferred type omits `value` (it resolves once
      // metric() is called with a concrete schema). The `in` check narrows without a cast.
      .superRefine((m, ctx) =>
        checkEvidence(
          {
            value: "value" in m ? m.value : undefined,
            evidence: m.evidence,
            unavailableReason: m.unavailableReason,
          },
          ctx,
        ),
      )
  );
}

export type Metric<T> = {
  value: T | null;
  evidence: Evidence;
  unavailableReason?: string | undefined;
  source: string;
  observedAt: string;
};

// Value shapes
const score = z.int().min(0).max(100);
const rank = z.int().min(1);
const nonNegativeInt = z.int().min(0);
const percent = z.number().min(0).max(100);
const starRating = z.number().min(0).max(5);
const ratio = z
  .strictObject({ count: nonNegativeInt, total: z.int().min(1) })
  .refine((r) => r.count <= r.total, "count cannot exceed total");
export type Ratio = z.infer<typeof ratio>;

export const signalUnitSchema = z.enum([
  "count",
  "perMonth",
  "percent",
  "rating",
]);
export type SignalUnit = z.infer<typeof signalUnitSchema>;

const comparativeSignal = z.strictObject({
  id,
  label: text,
  unit: signalUnitSchema,
  subject: metric(z.number().min(0)),
  leader: metric(z.number().min(0)),
});

const answer = z.strictObject({
  engineId: id,
  question: text,
  answerExcerpt: text,
  subjectMentioned: z.boolean(),
  source: text,
  observedAt: timestamp,
});

/** Sections every viewer may see. */
const freeSections = {
  schemaVersion: z.literal(SCHEMA_VERSION),
  dataMode: dataModeSchema,
  metadata: z.strictObject({
    snapshotId: text,
    createdAt: timestamp,
    scanDate: z.iso.date(),
  }),
  subject: z.strictObject({
    businessName: text,
    category: text,
  }),
  scope: z.strictObject({
    city: text,
    region: text,
    postalCode: text,
    country: z.string().length(2),
  }),
  methodology: z.strictObject({
    version: text,
  }),
  score: z.strictObject({
    value: metric(score),
    benchmark: z.strictObject({
      leaderScore: metric(score),
      rank: metric(rank),
      rankedCount: metric(z.int().min(1)),
    }),
  }),
  visibility: z.strictObject({
    mentionFrequency: metric(ratio),
    firstChoiceFrequency: metric(ratio),
    engineCoverage: metric(ratio),
  }),
  reviews: z.strictObject({
    rating: metric(starRating),
    count: metric(nonNegativeInt),
    newPerMonth: metric(z.number().min(0)),
    replyRatePercent: metric(percent),
  }),
  reviewAnalysis: metric(
    z.strictObject({
      summary: text,
      themes: z.array(text),
    }),
  ),
  engineBreakdown: z
    .array(
      z.strictObject({
        engineId: id,
        label: text,
        mentions: metric(ratio),
      }),
    )
    .min(1),
  representativeAnswer: answer,
  /** Anonymized: labels only. Real names exist only in premium.competitorIdentities. */
  leaderboard: z
    .array(
      z.strictObject({
        rank,
        label: text,
        isSubject: z.boolean(),
        score: metric(score),
      }),
    )
    .min(1),
  comparativeSignals: z.array(comparativeSignal),
  gaps: z
    .array(
      z.strictObject({
        id,
        title: text,
        severity: z.enum(["High", "Medium", "Low"]),
        detail: text,
      }),
    )
    .max(3),
  premiumPreviews: z.array(
    z.strictObject({
      id,
      title: text,
      description: text,
    }),
  ),
  limitations: z.array(text).min(1),
};

/** Data only an entitled viewer may receive. Never sent to a free viewer, not even empty. */
export const premiumSectionSchema = z.strictObject({
  competitorIdentities: z.array(
    z.strictObject({
      label: text,
      businessName: text,
    }),
  ),
  additionalAnswers: z.array(answer),
  lockedSignals: z.array(comparativeSignal),
});

export const reportSnapshotSchemaV1 = z
  .strictObject({
    ...freeSections,
    premium: premiumSectionSchema,
  })
  .superRefine((s, ctx) => {
    const subjects = s.leaderboard.filter((e) => e.isSubject);
    if (subjects.length !== 1) {
      ctx.addIssue({
        code: "custom",
        path: ["leaderboard"],
        message: "The leaderboard must contain exactly one subject entry.",
      });
    }
    const identified = new Set(
      s.premium.competitorIdentities.map((c) => c.label),
    );
    s.leaderboard.forEach((entry, i) => {
      if (!entry.isSubject && !identified.has(entry.label)) {
        ctx.addIssue({
          code: "custom",
          path: ["leaderboard", i, "label"],
          message:
            "Every anonymized competitor label needs a premium identity.",
        });
      }
    });
  });

export type ReportSnapshot = z.infer<typeof reportSnapshotSchemaV1>;

/** What a free viewer receives. Strict: any key not listed here fails to parse. */
export const freeReportProjectionSchema = z.strictObject({
  projection: z.literal("free"),
  ...freeSections,
});
export type FreeReportProjection = z.infer<typeof freeReportProjectionSchema>;

export const premiumReportProjectionSchema = z.strictObject({
  projection: z.literal("premium"),
  ...freeSections,
  premium: premiumSectionSchema,
});
export type PremiumReportProjection = z.infer<
  typeof premiumReportProjectionSchema
>;
