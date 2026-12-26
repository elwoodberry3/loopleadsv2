import "server-only";
import { queueAlert } from "@/server/alerts/store";
import { trackEvent } from "@/server/events/store";
import { tradeNoun, tunedCategory } from "@/domain/report/trade";
import { loadListings } from "@/server/reports/listings-store";
import type { UnavailableReason } from "@/contracts/baseline-report";
import { DEEP_SURFACES, type DeepSurface } from "@/contracts/deep-report";
import { US_STATES } from "@/contracts/us-states";
import { answerNamesBusiness, normalizeName } from "@/domain/baseline/build";
import {
  buildDeepReport,
  namedCandidates,
  type Candidate,
  type StandingPlan,
} from "@/domain/deep/build";
import {
  answerCost,
  DEEP_PRICES,
  fitsBudget,
  WORST_CASE_PER_ANSWER,
} from "@/domain/deep/cost";
import { buildDeepQuestions, coreServices } from "@/domain/deep/questions";
import type { AiCallResult } from "@/integrations/ai-surfaces/clients";
import type { PlacesSearchResult } from "@/integrations/places/client";
import type { WebsiteInspection } from "@/integrations/website/inspect";
import { log } from "@/server/log";
import {
  completeDeepScan,
  failDeepAttempt,
  loadAnswers,
  loadDeepRun,
  pendingAnswers,
  recordAnswer,
  releaseDeepRun,
  saveDeepPlan,
  skipRemaining,
  type PlannedAnswer,
} from "@/server/scan/deep-store";
import {
  claimScanRuns,
  loadScanTarget,
  type ScanTarget,
} from "@/server/scan/store";
import { requestPdfJobs } from "@/use-cases/reports/pdf-request";
import {
  BASELINE_COST_CAP_USD,
  runBaselineScan,
  serviceTerm,
  type BaselineProviders,
} from "./baseline";

/** Deep queue (S4): one run per claim, short claims, progress resets the retry count. */
export const DEEP_QUEUE = {
  leaseSeconds: 330,
  maxAttempts: 4,
  answersPerClaim: 24,
  concurrency: 6,
  runsPerQuestion: 3,
  /** Stop starting new calls after this long in one claim (the function limit is 300 s). */
  claimBudgetMs: 200_000,
} as const;

export type DeepAsk = (
  question: string,
  ctx: {
    city: string;
    regionName: string;
    maps: { lat: number; lng: number } | null;
  },
) => Promise<AiCallResult>;

/** Provider calls a deep scan makes. Live and fixture versions share this shape. */
export type DeepProviders = {
  searchPlaces:
    ((query: string, pageSize: number) => Promise<PlacesSearchResult>) | null;
  inspectWebsite: (url: string) => Promise<WebsiteInspection>;
  ai: Partial<Record<DeepSurface, DeepAsk>>;
};

/** The free checklist is rerun with the deep scan's own providers (owner, 2026-12-12). */
function baselineProvidersFrom(p: DeepProviders): BaselineProviders {
  const chat = p.ai.chatgpt_api_web_search;
  const search = p.ai.gemini_api_google_search;
  return {
    searchPlaces: p.searchPlaces ? (q) => p.searchPlaces!(q, 5) : null,
    inspectWebsite: p.inspectWebsite,
    ai: {
      ...(chat && {
        chatgpt_api_web_search: (q, loc) => chat(q, { ...loc, maps: null }),
      }),
      ...(search && {
        gemini_api_google_search: (q, loc) => search(q, { ...loc, maps: null }),
      }),
    },
  };
}

const EMERGENCY = new Set([
  "hvac",
  "plumbing",
  "electrical",
  "roofing",
  "garage-door",
  "water-damage-restoration",
  "water-heater",
]);

type Plan = {
  candidates: Candidate[];
  standing: StandingPlan;
  site:
    | { status: "ok"; text: string }
    | { status: "unavailable"; reason: UnavailableReason };
  maps: { lat: number; lng: number } | null;
  expectedServices: string[];
  serviceCities: string[];
  emergencyCategory: boolean;
  /** Emergency and licence checks apply (tuned trades only, LL-CR-2026-1226-001). */
  tradeChecks: boolean;
  baseline: unknown;
  self: { name: string; website: string | null };
  /** City, state and service cities, for the generic-name guard (absent in old plans). */
  places?: string[];
};

/** "1234 Main St, Hilliard, OH 43026, USA" → "1234 Main St, Hilliard". */
function shortArea(address: string | null | undefined): string | null {
  if (!address) return null;
  const parts = address
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.slice(0, 2).join(", ").slice(0, 120) || null;
}

const hostOf = (url: string | null | undefined) => {
  try {
    return url
      ? new URL(url).hostname.replace(/^www\./, "").toLowerCase()
      : null;
  } catch {
    return null;
  }
};

/** Builds the fixed plan: checklist rerun, Google standing and competitors, questions. */
export async function planDeepScan(
  target: ScanTarget,
  providers: DeepProviders,
) {
  const scan = await runBaselineScan(
    target,
    baselineProvidersFrom(providers),
    async () => {},
  );
  let spent =
    BASELINE_COST_CAP_USD.places +
    BASELINE_COST_CAP_USD.chatgpt +
    BASELINE_COST_CAP_USD.gemini;
  const service = serviceTerm(target.categorySlug);
  // Search for the trade ("electricians"), not the category ("electrical"), so a power
  // utility doesn't come back as a competitor. Any other category searches Google's own
  // category name ("funeral home in Kalamazoo, MI").
  const query = tunedCategory(target.categorySlug)
    ? `${tradeNoun(target.categorySlug, service).many} in ${target.city}, ${target.region}`
    : `${service} in ${target.city}, ${target.region}`;
  let candidates: Candidate[] = [];
  let standing: StandingPlan = {
    status: "unavailable",
    reason: "not_configured",
  };
  let location: { lat: number; lng: number } | null = null;
  if (providers.searchPlaces) {
    spent += DEEP_PRICES.placesSearch;
    const found = await providers.searchPlaces(query, 20);
    if (found.ok) {
      candidates = found.places.map((p, i) => ({
        placeId: p.id,
        name: p.name,
        rating: p.rating,
        reviews: p.reviews,
        website: p.website,
        rank: i + 1,
        area: shortArea(p.address),
      }));
      const host = hostOf(target.website);
      const name = normalizeName(target.businessName);
      const selfIdx = found.places.findIndex(
        (p) =>
          (host && hostOf(p.website) === host) ||
          normalizeName(p.name) === name,
      );
      const self = scan.place.status === "found" ? scan.place.place : null;
      standing = {
        status: "ok",
        query,
        self: {
          found: self !== null || selfIdx >= 0,
          rating: self?.rating ?? found.places[selfIdx]?.rating ?? null,
          reviews: self?.reviews ?? found.places[selfIdx]?.reviews ?? null,
          rank: selfIdx >= 0 ? selfIdx + 1 : null,
        },
      };
      location =
        (selfIdx >= 0 ? found.places[selfIdx]?.location : null) ??
        found.places.find((p) => p.location)?.location ??
        null;
    } else {
      standing = {
        status: "unavailable",
        reason: found.code === "quota" ? "quota_exceeded" : "provider_error",
      };
    }
  }
  const site: Plan["site"] =
    scan.site.status === "ok"
      ? { status: "ok", text: scan.site.text.slice(0, 30_000) }
      : {
          status: "unavailable",
          reason:
            scan.site.status === "no_website"
              ? "no_website"
              : "website_unreachable",
        };
  const serviceCities = target.serviceArea.filter(
    (a) => !/^\d{5}(-\d{4})?$/.test(a.trim()),
  );
  const plan: Plan = {
    candidates,
    standing,
    site,
    maps: location ?? null,
    expectedServices: coreServices(target.categorySlug, service),
    serviceCities,
    emergencyCategory: EMERGENCY.has(tunedCategory(target.categorySlug) ?? ""),
    tradeChecks: tunedCategory(target.categorySlug) !== null,
    places: [target.city, target.region, ...serviceCities],
    baseline: scan.report,
    self: {
      name: target.businessName,
      website:
        target.website ??
        (scan.place.status === "found" ? scan.place.place.website : null),
    },
  };
  const questions = buildDeepQuestions({
    categorySlug: target.categorySlug,
    service,
    city: target.city,
    region: target.region,
    serviceCities,
  });
  const slots: PlannedAnswer[] = [];
  for (let run = 1; run <= DEEP_QUEUE.runsPerQuestion; run++)
    for (const q of questions)
      for (const surface of DEEP_SURFACES)
        slots.push({
          questionId: q.id,
          style: q.style,
          question: q.text,
          surface,
          run,
        });
  return { plan, slots, spentUsd: spent };
}

/** Asks one planned answer and records it with its ESTIMATED cost. */
async function askOne(
  orgId: string,
  runId: string,
  slot: { id: string; question: string; surface: string },
  plan: Plan,
  target: ScanTarget,
  providers: DeepProviders,
): Promise<number> {
  const surface = slot.surface as DeepSurface;
  const ask = providers.ai[surface];
  const started = Date.now();
  const regionName =
    US_STATES.find((s) => s.code === target.region)?.name ?? target.region;
  if (!ask || (surface === "gemini_api_google_maps" && !plan.maps)) {
    await recordAnswer(orgId, runId, slot.id, {
      status: "failed",
      errorCode: "not_configured",
      ms: 0,
      costUsd: 0,
    });
    return 0;
  }
  const r = await ask(slot.question, {
    city: target.city,
    regionName,
    maps: surface === "gemini_api_google_maps" ? plan.maps : null,
  });
  const ms = Date.now() - started;
  // A failed call is still billed at the worst case unless the provider refused it outright.
  const cost = r.ok
    ? answerCost(surface, r.usage)
    : r.code === "quota"
      ? 0
      : WORST_CASE_PER_ANSWER[surface];
  if (!r.ok) {
    await recordAnswer(orgId, runId, slot.id, {
      status: "failed",
      errorCode: r.code,
      ms,
      costUsd: cost,
    });
    return cost;
  }
  await recordAnswer(orgId, runId, slot.id, {
    status: "ok",
    namedSelf: answerNamesBusiness(r, plan.self, plan.places ?? []),
    named: namedCandidates(r, plan.candidates, plan.self, plan.places ?? []),
    citations: r.citations,
    model: r.model,
    ms,
    costUsd: cost,
  });
  return cost;
}

type Claimed = {
  id: string;
  organizationId: string;
  reportRequestId: string;
  attempts: number;
};

/** "more" = the run has work left and was handed back; "done" = finished or failed. */
async function processOne(
  job: Claimed,
  providersFor: (t: ScanTarget) => DeepProviders,
): Promise<"more" | "done"> {
  const ref = { scanRunId: job.id, attempt: job.attempts };
  try {
    const run = await loadDeepRun(job.organizationId, job.id);
    const target = await loadScanTarget(job.organizationId, job.id);
    if (!run || !target || run.budgetUsd === null)
      throw new Error("run_missing");
    const providers = providersFor(target);
    const ceiling = run.budgetUsd;
    let spent = run.costUsd;

    if (!run.plan) {
      await trackEvent(job.organizationId, "report.generation.started", {
        reportRequestId: job.reportRequestId,
        kind: "full",
      });
      const { plan, slots, spentUsd } = await planDeepScan(target, providers);
      await saveDeepPlan(job.organizationId, job.id, plan, slots, spentUsd);
      spent += spentUsd;
      log.info("deep.planned", {
        ...ref,
        answers: slots.length,
        candidates: plan.candidates.length,
      });
      await releaseDeepRun(job.organizationId, job.id, "answers");
      return "more";
    }
    const plan = run.plan as Plan;

    const started = Date.now();
    const slots = await pendingAnswers(
      job.organizationId,
      job.id,
      DEEP_QUEUE.answersPerClaim,
    );
    let reserved = 0;
    let stopped = false;
    let next = 0;
    const worker = async () => {
      while (next < slots.length && !stopped) {
        if (Date.now() - started > DEEP_QUEUE.claimBudgetMs) return;
        const slot = slots[next++]!;
        const surface = slot.surface as DeepSurface;
        if (!fitsBudget(spent, reserved, surface, ceiling)) {
          stopped = true;
          return;
        }
        reserved += WORST_CASE_PER_ANSWER[surface];
        try {
          spent += await askOne(
            job.organizationId,
            job.id,
            slot,
            plan,
            target,
            providers,
          );
        } finally {
          reserved -= WORST_CASE_PER_ANSWER[surface];
        }
      }
    };
    await Promise.all(Array.from({ length: DEEP_QUEUE.concurrency }, worker));

    if (stopped) {
      const skipped = await skipRemaining(job.organizationId, job.id);
      log.warn("deep.budget_reached", {
        ...ref,
        skipped,
        spentUsd: Math.round(spent * 100) / 100,
      });
    } else if (
      (await pendingAnswers(job.organizationId, job.id, 1)).length > 0
    ) {
      log.info("deep.chunk", {
        ...ref,
        asked: slots.length,
        spentUsd: Math.round(spent * 100) / 100,
      });
      await releaseDeepRun(job.organizationId, job.id, "answers");
      return "more";
    }

    const answers = await loadAnswers(job.organizationId, job.id);
    // The customer's latest listing answers for this business ("you told us", S6).
    const listings =
      (await loadListings(job.organizationId, job.reportRequestId)) ?? [];
    const report = buildDeepReport({
      business: {
        name: target.businessName,
        city: target.city,
        region: target.region,
        categorySlug: target.categorySlug,
      },
      dataMode: target.dataMode,
      observedAt: new Date(),
      budget: { ceilingUsd: ceiling, spentUsd: spent, stoppedEarly: stopped },
      baseline: plan.baseline as Parameters<
        typeof buildDeepReport
      >[0]["baseline"],
      candidates: plan.candidates,
      standing: plan.standing,
      site: plan.site,
      expectedServices: plan.expectedServices,
      serviceCities: plan.serviceCities,
      emergencyCategory: plan.emergencyCategory,
      tradeChecks: plan.tradeChecks,
      answers,
      listings,
    });
    const partial = answers.some((a) => a.status !== "ok");
    const { reportFileId } = await completeDeepScan({
      organizationId: job.organizationId,
      scanRunId: job.id,
      reportRequestId: job.reportRequestId,
      report,
      partial,
    });
    log.info("deep.completed", {
      ...ref,
      answered: report.overall.answered,
      spentUsd: report.budget.spentUsd,
      stoppedEarly: stopped,
    });
    if (reportFileId) await requestPdfJobs([reportFileId]);
    return "done";
  } catch (error) {
    const final = job.attempts >= DEEP_QUEUE.maxAttempts;
    log.error("deep.failed", { ...ref, final, error });
    await failDeepAttempt({
      organizationId: job.organizationId,
      scanRunId: job.id,
      errorCode:
        error instanceof Error ? error.message.slice(0, 60) : "unknown",
      final,
    }).catch((e: unknown) =>
      log.error("deep.release_failed", { ...ref, error: e }),
    );
    if (final) {
      await trackEvent(job.organizationId, "report.generation.failed", {
        reportRequestId: job.reportRequestId,
        kind: "full",
        data: { stage: "scan" },
      });
      await queueAlert(job.organizationId, "scan_failed", job.id, {
        reportRequestId: job.reportRequestId,
        detail: `full:${error instanceof Error ? error.message.slice(0, 60) : "unknown"}`,
      });
    }
    // A retry waits for the next start (report page or a later call), never a hot loop.
    return "done";
  }
}

/**
 * Moves started deep runs forward: plan, claims of answers, then the final report. With
 * `untilMs`, keeps claiming the same run inside this one function call until it is done
 * or the time is nearly up, so a deep scan does not depend on the app calling itself
 * (Vercel stops functions that keep calling themselves). Without it, one step only.
 */
export async function processDeepRuns(
  providersFor: (t: ScanTarget) => DeepProviders,
  opts: { ids?: string[]; untilMs?: number } = {},
): Promise<{ claimed: number; more: boolean }> {
  let claimed = 0;
  let more = false;
  do {
    const jobs = await claimScanRuns(
      1,
      DEEP_QUEUE.leaseSeconds,
      DEEP_QUEUE.maxAttempts,
      opts.ids,
      "deep",
    );
    if (!jobs.length) return { claimed, more: false };
    claimed += jobs.length;
    more = (await processOne(jobs[0]!, providersFor)) === "more";
  } while (
    more &&
    opts.untilMs !== undefined &&
    Date.now() + DEEP_QUEUE.claimBudgetMs + 40_000 < opts.untilMs
  );
  return { claimed, more };
}
