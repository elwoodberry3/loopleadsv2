import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import {
  DEEP_SCHEMA_VERSION,
  deepReportSchema,
  type DeepReport,
  type DeepSurface,
  type QuestionStyle,
} from "@/contracts/deep-report";
import type { AnswerRow } from "@/domain/deep/build";
import { tables, withOrg } from "@/server/db";
import { queueReportPdf } from "@/server/reports/file-store";

export type DeepRun = {
  id: string;
  reportRequestId: string;
  status: "queued" | "running" | "partial" | "complete" | "failed";
  dataMode: "fixture" | "live";
  costUsd: number;
  budgetUsd: number | null;
  plan: unknown;
  attempts: number;
  lockedUntil: Date | null;
};

/** The deep run, read inside its organization. */
export async function loadDeepRun(
  organizationId: string,
  scanRunId: string,
): Promise<DeepRun | null> {
  const rows = await withOrg(organizationId, (tx) =>
    tx
      .select({
        id: tables.scanRun.id,
        reportRequestId: tables.scanRun.reportRequestId,
        status: tables.scanRun.status,
        dataMode: tables.scanRun.dataMode,
        costUsd: tables.scanRun.costUsd,
        budgetUsd: tables.scanRun.budgetUsd,
        plan: tables.scanRun.plan,
        attempts: tables.scanRun.attempts,
        lockedUntil: tables.scanRun.lockedUntil,
      })
      .from(tables.scanRun)
      .where(
        and(eq(tables.scanRun.id, scanRunId), eq(tables.scanRun.kind, "deep")),
      ),
  );
  return rows[0] ?? null;
}

export type PlannedAnswer = {
  questionId: string;
  style: QuestionStyle;
  question: string;
  surface: DeepSurface;
  run: number;
};

/** Saves the fixed plan and its answer slots in one unit of work (idempotent per slot). */
export async function saveDeepPlan(
  organizationId: string,
  scanRunId: string,
  plan: unknown,
  slots: PlannedAnswer[],
  spentUsd: number,
): Promise<void> {
  await withOrg(organizationId, async (tx) => {
    for (let i = 0; i < slots.length; i += 200)
      await tx
        .insert(tables.scanAnswer)
        .values(
          slots.slice(i, i + 200).map((s) => ({
            organizationId,
            scanRunId,
            ...s,
          })),
        )
        .onConflictDoNothing();
    await tx
      .update(tables.scanRun)
      .set({
        plan,
        costUsd: sql`${tables.scanRun.costUsd} + ${spentUsd}`,
        updatedAt: new Date(),
      })
      .where(eq(tables.scanRun.id, scanRunId));
  });
}

/** The next answer slots still to ask, in a fixed order (runs interleaved). */
export async function pendingAnswers(
  organizationId: string,
  scanRunId: string,
  limit: number,
) {
  return withOrg(organizationId, (tx) =>
    tx
      .select({
        id: tables.scanAnswer.id,
        questionId: tables.scanAnswer.questionId,
        question: tables.scanAnswer.question,
        surface: tables.scanAnswer.surface,
        run: tables.scanAnswer.run,
      })
      .from(tables.scanAnswer)
      .where(
        and(
          eq(tables.scanAnswer.scanRunId, scanRunId),
          eq(tables.scanAnswer.status, "pending"),
        ),
      )
      .orderBy(
        asc(tables.scanAnswer.run),
        asc(tables.scanAnswer.createdAt),
        asc(tables.scanAnswer.id),
      )
      .limit(limit),
  );
}

/** Stores one answer and adds its ESTIMATED cost to the run, atomically. */
export async function recordAnswer(
  organizationId: string,
  scanRunId: string,
  answerId: string,
  result:
    | {
        status: "ok";
        namedSelf: boolean;
        named: string[];
        citations: string[];
        model: string | null;
        ms: number;
        costUsd: number;
      }
    | { status: "failed"; errorCode: string; ms: number; costUsd: number },
): Promise<void> {
  const now = new Date();
  await withOrg(organizationId, async (tx) => {
    await tx
      .update(tables.scanAnswer)
      .set(
        result.status === "ok"
          ? {
              status: "ok",
              namedSelf: result.namedSelf,
              named: result.named,
              citations: result.citations.slice(0, 5),
              model: result.model?.slice(0, 100) ?? null,
              ms: result.ms,
              costUsd: result.costUsd,
              errorCode: null,
              answeredAt: now,
              updatedAt: now,
            }
          : {
              status: "failed",
              errorCode: result.errorCode.slice(0, 80),
              ms: result.ms,
              costUsd: result.costUsd,
              answeredAt: now,
              updatedAt: now,
            },
      )
      .where(
        and(
          eq(tables.scanAnswer.id, answerId),
          eq(tables.scanAnswer.status, "pending"),
        ),
      );
    if (result.costUsd > 0)
      await tx
        .update(tables.scanRun)
        .set({ costUsd: sql`${tables.scanRun.costUsd} + ${result.costUsd}` })
        .where(eq(tables.scanRun.id, scanRunId));
  });
}

/** The ceiling is reached: every slot still pending is skipped ("not measured"). */
export async function skipRemaining(
  organizationId: string,
  scanRunId: string,
): Promise<number> {
  const rows = await withOrg(organizationId, (tx) =>
    tx
      .update(tables.scanAnswer)
      .set({
        status: "skipped",
        errorCode: "budget_reached",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(tables.scanAnswer.scanRunId, scanRunId),
          eq(tables.scanAnswer.status, "pending"),
        ),
      )
      .returning({ id: tables.scanAnswer.id }),
  );
  return rows.length;
}

const namedSchema = z.array(z.string()).catch([]);

export async function loadAnswers(
  organizationId: string,
  scanRunId: string,
): Promise<AnswerRow[]> {
  const rows = await withOrg(organizationId, (tx) =>
    tx
      .select()
      .from(tables.scanAnswer)
      .where(eq(tables.scanAnswer.scanRunId, scanRunId))
      .orderBy(asc(tables.scanAnswer.createdAt), asc(tables.scanAnswer.id)),
  );
  return rows.map((r) => ({
    questionId: r.questionId,
    style: r.style as QuestionStyle,
    question: r.question,
    surface: r.surface as DeepSurface,
    run: r.run,
    status: r.status,
    namedSelf: r.namedSelf,
    named: namedSchema.parse(r.named),
    citations: namedSchema.parse(r.citations),
    model: r.model,
    errorCode: r.errorCode,
  }));
}

/** Answer slots by status, for progress. */
export async function answerCounts(organizationId: string, scanRunId: string) {
  const rows = await withOrg(organizationId, (tx) =>
    tx
      .select({
        status: tables.scanAnswer.status,
        n: sql<number>`count(*)::int`,
      })
      .from(tables.scanAnswer)
      .where(eq(tables.scanAnswer.scanRunId, scanRunId))
      .groupBy(tables.scanAnswer.status),
  );
  const n = (s: string) => rows.find((r) => r.status === s)?.n ?? 0;
  const total = rows.reduce((t, r) => t + r.n, 0);
  return { total, pending: n("pending"), done: total - n("pending") };
}

/** A claim that made progress hands the run back with its retry count reset. */
export async function releaseDeepRun(
  organizationId: string,
  scanRunId: string,
  currentStep: string,
): Promise<void> {
  await withOrg(organizationId, (tx) =>
    tx
      .update(tables.scanRun)
      .set({
        status: "queued",
        attempts: 0,
        lockedUntil: null,
        currentStep,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(tables.scanRun.id, scanRunId),
          eq(tables.scanRun.status, "running"),
        ),
      ),
  );
}

/** A failed claim: back to the queue, or failed for good. The free report is untouched. */
export async function failDeepAttempt(args: {
  organizationId: string;
  scanRunId: string;
  errorCode: string;
  final: boolean;
}): Promise<void> {
  const now = new Date();
  await withOrg(args.organizationId, (tx) =>
    tx
      .update(tables.scanRun)
      .set({
        status: args.final ? "failed" : "queued",
        errorCode: args.errorCode.slice(0, 80),
        lockedUntil: null,
        finishedAt: args.final ? now : null,
        updatedAt: now,
      })
      .where(eq(tables.scanRun.id, args.scanRunId)),
  );
}

/** Stores the immutable deep snapshot, finishes the run and queues its PDF, atomically. */
export async function completeDeepScan(args: {
  organizationId: string;
  scanRunId: string;
  reportRequestId: string;
  report: DeepReport;
  partial: boolean;
}): Promise<{ reportFileId: string | null }> {
  const report = deepReportSchema.parse(args.report);
  const now = new Date();
  return withOrg(args.organizationId, async (tx) => {
    // Only the worker holding a live run may finish it: a run stopped for a refund
    // (S5) never gets a snapshot afterwards.
    const [held] = await tx
      .update(tables.scanRun)
      .set({ updatedAt: now })
      .where(
        and(
          eq(tables.scanRun.id, args.scanRunId),
          eq(tables.scanRun.status, "running"),
        ),
      )
      .returning({ id: tables.scanRun.id });
    if (!held) throw new Error("run_not_running");
    const [snapshot] = await tx
      .insert(tables.reportSnapshot)
      .values({
        organizationId: args.organizationId,
        reportRequestId: args.reportRequestId,
        scanRunId: args.scanRunId,
        schemaVersion: DEEP_SCHEMA_VERSION,
        dataMode: report.dataMode,
        payload: report,
      })
      .returning({ id: tables.reportSnapshot.id });
    await tx
      .update(tables.scanRun)
      .set({
        status: args.partial ? "partial" : "complete",
        currentStep: null,
        lockedUntil: null,
        finishedAt: now,
        updatedAt: now,
      })
      .where(eq(tables.scanRun.id, args.scanRunId));
    const reportFileId = await queueReportPdf(tx, {
      organizationId: args.organizationId,
      reportRequestId: args.reportRequestId,
      reportSnapshotId: snapshot!.id,
    });
    return { reportFileId };
  });
}

export type DeepState =
  | { state: "none" }
  | {
      state: "waiting" | "running" | "failed" | "refunded";
      scanRunId: string;
      done: number;
      total: number;
      lockedUntil: Date | null;
      startable: boolean;
      attempts: number;
    }
  | { state: "ready"; report: DeepReport };

/**
 * The deep report of a request as the page shows it. "waiting" = paid, not started (S4
 * starts by hand); the report itself only once its snapshot exists.
 */
export async function loadDeepState(
  organizationId: string,
  reportRequestId: string,
): Promise<DeepState> {
  return withOrg(organizationId, async (tx) => {
    const [run] = await tx
      .select({
        id: tables.scanRun.id,
        status: tables.scanRun.status,
        budgetUsd: tables.scanRun.budgetUsd,
        lockedUntil: tables.scanRun.lockedUntil,
        attempts: tables.scanRun.attempts,
        errorCode: tables.scanRun.errorCode,
      })
      .from(tables.scanRun)
      .where(
        and(
          eq(tables.scanRun.reportRequestId, reportRequestId),
          eq(tables.scanRun.kind, "deep"),
        ),
      )
      .orderBy(desc(tables.scanRun.createdAt))
      .limit(1);
    if (!run) return { state: "none" };
    if (run.status === "complete" || run.status === "partial") {
      const [snap] = await tx
        .select({ payload: tables.reportSnapshot.payload })
        .from(tables.reportSnapshot)
        .where(eq(tables.reportSnapshot.scanRunId, run.id));
      const parsed = deepReportSchema.safeParse(snap?.payload);
      if (parsed.success) return { state: "ready", report: parsed.data };
    }
    const counts = await tx
      .select({
        status: tables.scanAnswer.status,
        n: sql<number>`count(*)::int`,
      })
      .from(tables.scanAnswer)
      .where(eq(tables.scanAnswer.scanRunId, run.id))
      .groupBy(tables.scanAnswer.status);
    const total = counts.reduce((t, r) => t + r.n, 0);
    const pending = counts.find((r) => r.status === "pending")?.n ?? 0;
    return {
      state:
        run.status === "failed" && run.errorCode === "refunded"
          ? "refunded"
          : run.status === "failed"
            ? "failed"
            : run.budgetUsd === null
              ? "waiting"
              : "running",
      scanRunId: run.id,
      done: total - pending,
      total,
      lockedUntil: run.lockedUntil,
      startable: run.budgetUsd !== null,
      attempts: run.attempts,
    };
  });
}
