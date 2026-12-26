"use server";

import { getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type {
  CalculatorErrorCode,
  CalculatorField,
  CalculatorFormState,
  CalculatorStep,
} from "@/contracts/calculator";
import { COOKIES } from "@/contracts/cookies";
import { LOCALE_FIELD, type Locale } from "@/contracts/locale";
import { getPathname } from "@/i18n/navigation";
import { isFunnelEnabled } from "@/use-cases/funnel";
import {
  saveCalculatorStep,
  submitCalculator,
} from "@/use-cases/intake/calculator";
import { parseLocale } from "@/use-cases/locale";
import { drainOutbox } from "@/use-cases/outbox/drain";
import { processScanRuns } from "@/use-cases/scan/baseline";
import { providersFor } from "@/use-cases/scan/providers";

/** Locale-aware /check URL; the step is the only query value (never personal data). */
function checkPath(locale: Locale, step?: CalculatorStep) {
  return getPathname({
    href: step ? { pathname: "/check", query: { step } } : "/check",
    locale,
  });
}

function formFields(formData: FormData): Record<string, string | undefined> {
  const form: Record<string, string | undefined> = {};
  for (const [key, value] of formData) {
    if (typeof value === "string") form[key] = value;
  }
  return form;
}

async function translator(locale: Locale) {
  const t = await getTranslations({ locale, namespace: "calculator.errors" });
  return (code: CalculatorErrorCode | undefined, suggestions?: string[]) =>
    code === "category_unknown"
      ? t(code, { suggestions: (suggestions ?? []).join(", ") })
      : code
        ? t(code)
        : undefined;
}

/**
 * One calculator step (Next, Back or Save). Works as a plain HTML form post when
 * JavaScript is off; the clicked button's `intent` value arrives with the form.
 */
export async function saveCalculatorStepAction(
  _previous: CalculatorFormState,
  formData: FormData,
): Promise<CalculatorFormState> {
  const locale = parseLocale(formData.get(LOCALE_FIELD));
  const message = await translator(locale);
  if (!isFunnelEnabled())
    return { status: "error", formError: message("unavailable") };

  const token = (await cookies()).get(COOKIES.session)?.value;
  const result = await saveCalculatorStep(token, formFields(formData));

  switch (result.kind) {
    case "go":
      redirect(checkPath(locale, result.step));
    case "gone":
      redirect(checkPath(locale));
    case "saved":
      return { status: "saved", values: result.values };
    case "invalid": {
      const fieldErrors: Partial<Record<CalculatorField, string>> = {};
      for (const [field, code] of Object.entries(result.fieldErrors))
        fieldErrors[field as CalculatorField] = message(
          code,
          result.categorySuggestions,
        );
      return {
        status: "invalid",
        fieldErrors,
        values: result.values,
        categoryName: result.categoryName,
      };
    }
    case "error":
      return { status: "error", formError: message(result.formError) };
  }
}

/** Review step: creates the report request, then shows the confirmation. */
export async function submitCalculatorAction(
  _previous: CalculatorFormState,
  formData: FormData,
): Promise<CalculatorFormState> {
  const locale = parseLocale(formData.get(LOCALE_FIELD));
  const message = await translator(locale);
  if (!isFunnelEnabled())
    return { status: "error", formError: message("unavailable") };

  const token = (await cookies()).get(COOKIES.session)?.value;
  const result = await submitCalculator(token);

  switch (result.kind) {
    case "submitted": {
      const eventId = result.outboxEventId;
      // HubSpot gets the business name after the response; the cron sweep retries.
      if (eventId)
        after(() => drainOutbox({ ids: [eventId] }).then(() => undefined));
      // The free baseline scan starts now; /check shows its real progress.
      const scanRunId = result.scanRunId;
      if (scanRunId)
        after(() =>
          processScanRuns(providersFor, { ids: [scanRunId] }).then(
            () => undefined,
          ),
        );
      redirect(checkPath(locale));
    }
    case "existing_report":
      redirect(
        getPathname({
          href: `/account/reports/${result.reportRequestId}`,
          locale,
        }),
      );
    case "go":
      redirect(checkPath(locale, result.step));
    case "gone":
      redirect(checkPath(locale));
    case "error":
      return { status: "error", formError: message(result.formError) };
  }
}
