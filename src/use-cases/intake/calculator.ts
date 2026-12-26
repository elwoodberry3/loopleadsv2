import {
  categoryName,
  resolveCategoryInput,
} from "@/contracts/category-catalog";
import { trackEvent } from "@/server/events/store";
import {
  CALCULATOR_FIELDS,
  CALCULATOR_INTENTS,
  STEP_SCHEMAS,
  calculatorSubmissionSchema,
  draftToInput,
  isCalculatorStep,
  type CalculatorDraft,
  type CalculatorErrorCode,
  type CalculatorField,
  type CalculatorIntent,
  type CalculatorStep,
  type FieldStep,
} from "@/contracts/calculator";
import {
  firstIncompleteStep,
  nextStep,
  previousStep,
  resolveStep,
  stepStates,
} from "@/domain/intake/calculator";
import {
  loadCalculatorSession,
  saveCalculatorDraft,
  submitCalculatorSession,
  type CalculatorSession,
} from "@/server/intake/calculator-store";
import { findIntakeSession } from "@/server/intake/store";
import { log } from "@/server/log";
import { isFixtureScan } from "@/server/config";
import { loadSessionReport } from "@/server/scan/store";
import { reportViewFor, type ReportView } from "@/use-cases/reports/view";
import { hmacKey, sha256Hex } from "@/server/security/crypto";
import {
  businessIdentity,
  FREE_REPORT_WINDOW_DAYS,
} from "@/domain/intake/business-identity";

/** Which fields belong to which step. */
const STEP_FIELDS: Record<FieldStep, readonly CalculatorField[]> = {
  business: ["businessName", "website"],
  location: ["streetAddress", "city", "region", "postalCode"],
  service: ["category", "serviceArea"],
};

/** Longest raw value kept per field (more is cut before storage). */
const MAX_RAW: Record<CalculatorField, number> = {
  businessName: 400,
  website: 400,
  streetAddress: 400,
  city: 400,
  region: 10,
  postalCode: 20,
  category: 80,
  serviceArea: 800,
};

type Resolved =
  | { state: "missing" | "expired" }
  | { state: "active" | "submitted"; session: CalculatorSession };

/** Resolves the intake session from the opaque cookie token. */
async function resolveSession(
  token: string | undefined,
  now: Date,
): Promise<Resolved> {
  if (!token || token.length > 200) return { state: "missing" };
  const ref = await findIntakeSession(sha256Hex(token));
  if (!ref) return { state: "missing" };
  if (ref.status === "expired" || ref.expiresAt <= now)
    return { state: "expired" };
  const session = await loadCalculatorSession(ref);
  if (!session) return { state: "missing" };
  return {
    state: session.status === "submitted" ? "submitted" : "active",
    session,
  };
}

/** The organization and intake session behind a submitted calculator cookie, if any. */
export async function resolveSubmittedSession(
  token: string | undefined,
  now = new Date(),
): Promise<{ organizationId: string; sessionId: string } | null> {
  const resolved = await resolveSession(token, now);
  if (resolved.state !== "submitted") return null;
  return {
    organizationId: resolved.session.organizationId,
    sessionId: resolved.session.sessionId,
  };
}

/** The landing-form email of a submitted funnel session: the sign-up code goes there. */
export async function submittedSessionEmail(
  token: string | undefined,
  now = new Date(),
): Promise<string | null> {
  const resolved = await resolveSession(token, now);
  return resolved.state === "submitted" ? resolved.session.email : null;
}

/**
 * The funnel's sign-up step (DEC-003): the landing-form email for the code, recorded as
 * "registration started" (§17). Null when the cookie isn't a submitted calculator.
 */
export async function beginFunnelSignUp(
  token: string | undefined,
  now = new Date(),
): Promise<string | null> {
  const resolved = await resolveSession(token, now);
  if (resolved.state !== "submitted" || !resolved.session.email) return null;
  await trackEvent(
    resolved.session.organizationId,
    "account.registration.started",
    { data: { channel: "funnel" } },
  );
  return resolved.session.email;
}

export type CalculatorView =
  | { state: "missing" | "expired" }
  | ({
      state: "submitted";
      /** The funnel's organization, compared with the signed-in account's. */
      organizationId: string;
      /** The landing-form email: the sign-up code goes there (masked on screen). */
      email: string | null;
    } & ReportView)
  | {
      state: "active";
      step: CalculatorStep;
      steps: ReturnType<typeof stepStates>;
      /** Saved values as typed, for the form and the review summary. */
      values: Partial<Record<CalculatorField, string>>;
      email: string | null;
    };

/** Everything the /check page needs. Personal data stays on the server-rendered page. */
export async function getCalculatorView(
  token: string | undefined,
  requested: string | undefined,
  now = new Date(),
): Promise<CalculatorView> {
  const resolved = await resolveSession(token, now);
  if (!("session" in resolved)) return { state: resolved.state };
  const { session } = resolved;
  if (resolved.state === "submitted") {
    const report = await loadSessionReport(
      session.organizationId,
      session.sessionId,
    );
    return {
      state: "submitted",
      organizationId: session.organizationId,
      email: session.email,
      ...reportViewFor(report, now),
    };
  }
  const step = resolveStep(
    isCalculatorStep(requested) ? requested : null,
    session.step,
    session.draft,
  );
  const input = draftToInput(session.draft);
  const values: Partial<Record<CalculatorField, string>> = {};
  for (const field of Object.keys(MAX_RAW) as CalculatorField[]) {
    const v = input[field];
    if (typeof v === "string" && v) values[field] = v;
  }
  return {
    state: "active",
    step,
    steps: stepStates(step, session.draft),
    values,
    email: session.email,
  };
}

export type SaveStepResult =
  | { kind: "go"; step: CalculatorStep }
  | { kind: "saved"; values: Partial<Record<CalculatorField, string>> }
  | {
      kind: "invalid";
      fieldErrors: Partial<Record<CalculatorField, CalculatorErrorCode>>;
      values: Partial<Record<CalculatorField, string>>;
      /** Closest category names when a typed category did not match (no JavaScript). */
      categorySuggestions?: string[];
      /** Display name of a known category id in `values`. */
      categoryName?: string;
    }
  | { kind: "gone"; state: "missing" | "expired" | "submitted" }
  | { kind: "error"; formError: CalculatorErrorCode };

function rawValues(
  step: FieldStep,
  form: Record<string, string | undefined>,
): Partial<Record<CalculatorField, string>> {
  const out: Partial<Record<CalculatorField, string>> = {};
  for (const field of STEP_FIELDS[step]) {
    const value = form[CALCULATOR_FIELDS[field]];
    out[field] = (value ?? "").slice(0, MAX_RAW[field]);
  }
  return out;
}

const parseIntent = (v: string | undefined): CalculatorIntent =>
  (CALCULATOR_INTENTS as readonly string[]).includes(v ?? "")
    ? (v as CalculatorIntent)
    : "next";

/**
 * Saves one step. "next" validates the step and moves on; "back" and "save" keep what
 * was typed without validating, so nothing is lost.
 */
export async function saveCalculatorStep(
  token: string | undefined,
  form: Record<string, string | undefined>,
  now = new Date(),
): Promise<SaveStepResult> {
  const stepValue = form[CALCULATOR_FIELDS.step];
  if (!isCalculatorStep(stepValue) || stepValue === "review")
    return { kind: "error", formError: "server_error" };
  const step: FieldStep = stepValue;
  const intent = parseIntent(form[CALCULATOR_FIELDS.intent]);
  const values = rawValues(step, form);

  try {
    const resolved = await resolveSession(token, now);
    if (resolved.state !== "active")
      return { kind: "gone", state: resolved.state };
    const { session } = resolved;
    const draft: CalculatorDraft = { ...session.draft, ...values };

    if (intent === "next") {
      const parsed = STEP_SCHEMAS[step].safeParse(draftToInput(draft));
      if (!parsed.success) {
        const fieldErrors: Partial<
          Record<CalculatorField, CalculatorErrorCode>
        > = {};
        for (const issue of parsed.error.issues) {
          const field = issue.path[0] as CalculatorField;
          if (STEP_FIELDS[step].includes(field) && !fieldErrors[field])
            fieldErrors[field] = issue.message as CalculatorErrorCode;
        }
        const chosen = values.category ? categoryName(values.category) : null;
        return {
          kind: "invalid",
          fieldErrors,
          values,
          ...(chosen ? { categoryName: chosen } : {}),
        };
      }
      if (step === "service") {
        // A typed name (no JavaScript) or a picked id; store the catalogue id.
        const match = resolveCategoryInput(
          String(draftToInput(draft).category ?? ""),
        );
        if (!match.ok)
          return {
            kind: "invalid",
            fieldErrors: {
              category: match.suggestions.length
                ? "category_unknown"
                : "category_required",
            },
            values,
            categorySuggestions: match.suggestions,
          };
        draft.category = match.id;
      }
    }

    const target =
      intent === "next"
        ? nextStep(step)
        : intent === "back"
          ? previousStep(step)
          : step;
    const saved = await saveCalculatorDraft(session, draft, target, now);
    if (!saved) return { kind: "gone", state: "submitted" };
    log.info("calculator.step_saved", {
      sessionId: session.sessionId,
      step,
      intent,
    });
    return intent === "save"
      ? { kind: "saved", values }
      : { kind: "go", step: target };
  } catch (error) {
    log.error("calculator.save_failed", { error });
    return { kind: "error", formError: "server_error" };
  }
}

export type SubmitCalculatorResult =
  | {
      kind: "submitted";
      outboxEventId: string | null;
      scanRunId: string | null;
    }
  /** Same organization, same business, inside the month: show that report instead. */
  | { kind: "existing_report"; reportRequestId: string }
  | { kind: "go"; step: CalculatorStep }
  | { kind: "gone"; state: "missing" | "expired" }
  | { kind: "error"; formError: CalculatorErrorCode };

/** Final step: creates the report request (once per session). */
export async function submitCalculator(
  token: string | undefined,
  now = new Date(),
): Promise<SubmitCalculatorResult> {
  try {
    const resolved = await resolveSession(token, now);
    if (!("session" in resolved))
      return { kind: "gone", state: resolved.state };
    if (resolved.state === "submitted")
      return { kind: "submitted", outboxEventId: null, scanRunId: null };
    const { session } = resolved;

    const parsed = calculatorSubmissionSchema.safeParse(
      draftToInput(session.draft),
    );
    if (!parsed.success)
      return { kind: "go", step: firstIncompleteStep(session.draft) };
    const category = resolveCategoryInput(parsed.data.category);
    if (!category.ok) return { kind: "go", step: "service" };
    parsed.data.category = category.id;

    const result = await submitCalculatorSession(
      session,
      parsed.data,
      session.draft,
      now,
      isFixtureScan() ? "fixture" : "live",
      {
        businessKey: hmacKey(
          "business",
          businessIdentity(parsed.data.businessName, parsed.data.postalCode),
        ),
        windowDays: FREE_REPORT_WINDOW_DAYS,
      },
    );
    if (result.kind === "not_active") return { kind: "gone", state: "missing" };
    if (result.kind === "duplicate") {
      log.info("calculator.duplicate_business", {
        sessionId: session.sessionId,
      });
      return {
        kind: "existing_report",
        reportRequestId: result.reportRequestId,
      };
    }
    if (result.kind === "limit_reached") {
      log.info("calculator.free_limit_reached", {
        sessionId: session.sessionId,
      });
      return { kind: "error", formError: "limit_reached" };
    }
    log.info("calculator.submitted", {
      sessionId: session.sessionId,
      reportRequestId: result.reportRequestId,
      created: result.kind === "created",
    });
    return {
      kind: "submitted",
      outboxEventId: result.outboxEventId,
      scanRunId: result.scanRunId,
    };
  } catch (error) {
    log.error("calculator.submit_failed", { error });
    return { kind: "error", formError: "server_error" };
  }
}
