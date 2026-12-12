import "server-only";
import {
  BASELINE_STEPS,
  type AiSurface,
  type BaselineStep,
  type StepState,
  type UnavailableReason,
} from "@/contracts/baseline-report";
import { INTERIM_CATEGORIES } from "@/contracts/categories";
import { US_STATES } from "@/contracts/us-states";
import {
  baselineQuestion,
  buildBaselineReport,
  normalizeName,
  type AiAnswer,
  type PlacesFacts,
  type WebsiteFacts,
} from "@/domain/baseline/build";
import type { AiCallResult } from "@/integrations/ai-surfaces/clients";
import type { PlacesSearchResult } from "@/integrations/places/client";
import {
  isDefiniteFailure,
  type WebsiteInspection,
} from "@/integrations/website/inspect";
import { log } from "@/server/log";
import { queueReportReadyEmails } from "@/server/reports/notify-store";
import { siteOriginFromEnv } from "@/use-cases/checkout/urls";
import { drainOutbox } from "@/use-cases/outbox/drain";
import {
  claimScanRuns,
  completeScan,
  endFailedAttempt,
  loadScanTarget,
  recordScanSteps,
  type ClaimedScan,
  type ScanTarget,
} from "@/server/scan/store";

/** Queue settings for scans (ADR-0009). A free scan takes well under the lease. */
export const SCAN_QUEUE = {
  leaseSeconds: 180,
  maxAttempts: 3,
  batch: 3,
} as const;

/**
 * Worst-case provider cost of one free scan in US dollars, from published prices
 * (2026-12): Places Text Search Enterprise $0.035; one ChatGPT web-search answer on
 * gpt-5.4-mini (about 17k input / 2.3k output tokens at $0.75 / $4.50 per 1M, plus about
 * three $0.01 searches) about $0.06, capped here at $0.10; one Gemini grounded answer
 * about $0.04, capped at
 * $0.06. The approved ceiling is $1 per free report (D11); a unit test holds this below it.
 */
export const BASELINE_COST_CAP_USD = {
  places: 0.035,
  chatgpt: 0.1,
  gemini: 0.06,
} as const;
export const BASELINE_CEILING_USD = 1;

/** Provider calls a baseline scan makes. Live and fixture versions share this shape. */
export type BaselineProviders = {
  searchPlaces: ((query: string) => Promise<PlacesSearchResult>) | null;
  inspectWebsite: (url: string) => Promise<WebsiteInspection>;
  ai: Partial<
    Record<
      AiSurface,
      (
        q: string,
        loc: { city: string; regionName: string },
      ) => Promise<AiCallResult>
    >
  >;
};

const SURFACES: AiSurface[] = [
  "chatgpt_api_web_search",
  "gemini_api_google_search",
];

/** The service in the customer's words: the category label without its explanation. */
export function serviceTerm(categorySlug: string): string {
  const label =
    INTERIM_CATEGORIES.find((c) => c.slug === categorySlug)?.label ??
    categorySlug;
  const bare = label.replace(/\s*\(.*\)\s*/, "").trim();
  return bare === bare.toUpperCase() ? bare : bare.toLowerCase();
}

const hostOf = (url: string | null | undefined) => {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
};

/** Picks the Places result that is this business: same website host, or same name. */
export function matchPlace(
  result: PlacesSearchResult,
  business: { name: string; website: string | null },
): PlacesFacts {
  if (!result.ok)
    return {
      status: "error",
      reason: result.code === "quota" ? "quota_exceeded" : "provider_error",
    };
  const host = hostOf(business.website);
  const name = normalizeName(business.name);
  const match =
    (host && result.places.find((p) => hostOf(p.website) === host)) ||
    result.places.find((p) => {
      const n = normalizeName(p.name);
      return (
        n === name ||
        (name.length >= 6 &&
          (n.includes(name) || (name.includes(n) && n.length >= 6)))
      );
    });
  if (!match) return { status: "not_found" };
  return {
    status: "found",
    place: {
      name: match.name,
      rating: match.rating,
      reviews: match.reviews,
      phone: match.phone,
      website: match.website,
      hasHours: match.hasHours,
    },
  };
}

const aiReason = (
  code: Extract<AiCallResult, { ok: false }>["code"],
): UnavailableReason =>
  code === "quota" ? "quota_exceeded" : "provider_error";

/**
 * Runs one free baseline scan: Google profile, then the website and the AI question in
 * parallel. A provider failure becomes an UNAVAILABLE item with its reason, never a zero
 * or a "not mentioned". Progress is written after each step for the status screen.
 */
export async function runBaselineScan(
  target: ScanTarget,
  providers: BaselineProviders,
  onProgress: (steps: StepState[]) => Promise<void>,
  now: () => Date = () => new Date(),
) {
  const steps: StepState[] = [];
  // Why a provider failed (codes and provider error text only), for the logs.
  const diagnostics: ScanDiagnostic[] = [];
  const diagnose = (
    source: ScanDiagnostic["source"],
    d: Omit<ScanDiagnostic, "source">,
  ) => diagnostics.push({ source, ...d });
  const mark = async (step: BaselineStep, state: StepState["state"]) => {
    const i = steps.findIndex((s) => s.step === step);
    const entry = { step, state, at: now().toISOString() };
    if (i >= 0) steps[i] = entry;
    else steps.push(entry);
    await onProgress([...steps]);
  };

  await mark("google", "running");
  let places: PlacesFacts = { status: "error", reason: "not_configured" };
  if (providers.searchPlaces) {
    const found = await providers.searchPlaces(
      `${target.businessName}, ${target.city}, ${target.region}`,
    );
    if (!found.ok)
      diagnose("places", {
        code: found.code,
        status: found.status,
        detail: found.detail,
      });
    places = matchPlace(found, {
      name: target.businessName,
      website: target.website,
    });
  }
  await mark("google", places.status === "error" ? "failed" : "done");

  const website =
    target.website ?? (places.status === "found" ? places.place.website : null);
  const regionName =
    US_STATES.find((s) => s.code === target.region)?.name ?? target.region;
  const question = baselineQuestion(
    serviceTerm(target.categorySlug),
    target.city,
    target.region,
  );

  await mark("website", "running");
  const sitePromise: Promise<WebsiteFacts> = website
    ? providers.inspectWebsite(website).then((r) =>
        r.status === "ok"
          ? {
              status: "ok",
              text: r.text,
              hasLocalBusinessMarkup: r.hasLocalBusinessMarkup,
              allowsAiCrawlers: r.allowsAiCrawlers,
              sitemap: r.sitemap,
            }
          : (diagnose("website", { code: r.code }),
            { status: "unreachable", definite: isDefiniteFailure(r.code) }),
      )
    : Promise.resolve({ status: "no_website" });
  const aiPromise = Promise.all(
    SURFACES.map(async (surface): Promise<AiAnswer> => {
      const ask = providers.ai[surface];
      if (!ask)
        return {
          surface,
          question,
          model: null,
          ok: false,
          reason: "not_configured",
        };
      const r = await ask(question, { city: target.city, regionName });
      if (!r.ok)
        diagnose(surface, { code: r.code, status: r.status, detail: r.detail });
      return r.ok
        ? {
            surface,
            question,
            model: r.model,
            ok: true,
            text: r.text,
            citations: r.citations,
          }
        : {
            surface,
            question,
            model: null,
            ok: false,
            reason: aiReason(r.code),
          };
    }),
  );

  const site = await sitePromise;
  await mark("website", site.status === "ok" ? "done" : "partial");
  await mark("ai", "running");
  const ai = await aiPromise;
  const aiOk = ai.filter((a) => a.ok).length;
  await mark(
    "ai",
    aiOk === ai.length ? "done" : aiOk > 0 ? "partial" : "failed",
  );

  await mark("report", "running");
  const report = buildBaselineReport({
    business: {
      name: target.businessName,
      city: target.city,
      region: target.region,
      categorySlug: target.categorySlug,
      website,
    },
    places,
    website: site,
    ai,
    dataMode: target.dataMode,
    observedAt: now(),
  });
  await mark("report", "done");
  const partial =
    places.status === "error" ||
    site.status === "unreachable" ||
    aiOk < ai.length;
  return { report, partial, steps, diagnostics };
}

export type ScanDiagnostic = {
  source: "places" | "website" | AiSurface;
  code: string;
  status?: number;
  detail?: string;
};

async function processOne(
  job: ClaimedScan,
  providersFor: (target: ScanTarget) => BaselineProviders,
) {
  const final = job.attempts >= SCAN_QUEUE.maxAttempts;
  try {
    if (job.kind !== "baseline") throw new Error("unsupported_kind");
    const target = await loadScanTarget(job.organizationId, job.id);
    if (!target) throw new Error("target_missing");
    const { report, partial, steps, diagnostics } = await runBaselineScan(
      target,
      providersFor(target),
      (s) =>
        recordScanSteps(job.organizationId, job.id, s, SCAN_QUEUE.leaseSeconds),
    );
    await completeScan({
      organizationId: job.organizationId,
      scanRunId: job.id,
      reportRequestId: job.reportRequestId,
      report,
      partial,
      steps,
    });
    log.info("scan.completed", {
      scanRunId: job.id,
      partial,
      attempt: job.attempts,
      // One line per scan that says what failed, so it shows in the log list itself.
      failures: diagnostics.map(
        (d) =>
          `${d.source}:${d.code}${d.status ? `:${d.status}` : ""}${
            d.detail ? ` (${d.detail.slice(0, 160)})` : ""
          }`,
      ),
    });
    // Tell the customer, if they already have an account (otherwise at sign-up).
    await notifyReportReady(job.organizationId);
    return "completed" as const;
  } catch (error) {
    log.error("scan.failed", {
      scanRunId: job.id,
      attempt: job.attempts,
      final,
      error,
    });
    await endFailedAttempt({
      organizationId: job.organizationId,
      scanRunId: job.id,
      reportRequestId: job.reportRequestId,
      errorCode: error instanceof Error ? error.message : "unknown",
      final,
    }).catch((e: unknown) =>
      log.error("scan.release_failed", { scanRunId: job.id, error: e }),
    );
    return final ? ("failed" as const) : ("retry" as const);
  }
}

/**
 * Claims and runs due scans (all of them, or only `ids`). Called with `after()` on submit,
 * by the status page when a run looks stalled, and by the cron sweep.
 */
export async function processScanRuns(
  providersFor: (target: ScanTarget) => BaselineProviders,
  opts: { ids?: string[] } = {},
) {
  const jobs = await claimScanRuns(
    SCAN_QUEUE.batch,
    SCAN_QUEUE.leaseSeconds,
    SCAN_QUEUE.maxAttempts,
    opts.ids,
  );
  const results = await Promise.all(
    jobs.map((j) => processOne(j, providersFor)),
  );
  return {
    claimed: jobs.length,
    completed: results.filter((r) => r === "completed").length,
    retry: results.filter((r) => r === "retry").length,
    failed: results.filter((r) => r === "failed").length,
  };
}

export { BASELINE_STEPS };

async function notifyReportReady(organizationId: string): Promise<void> {
  try {
    const ids = await queueReportReadyEmails(
      organizationId,
      siteOriginFromEnv(),
    );
    if (ids.length) await drainOutbox({ ids });
  } catch (error) {
    // The report is ready either way; a missed email never fails the scan.
    log.error("scan.notify_failed", { error });
  }
}
