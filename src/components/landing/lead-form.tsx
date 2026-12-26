"use client";

import { useActionState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import {
  LEAD_FORM_FIELDS,
  initialLeadFormState,
  type LeadFormState,
} from "@/contracts/lead-form";
import { LOCALE_FIELD, type Locale } from "@/contracts/locale";
import { track } from "./analytics";
import { CategoryPicker, type CategoryPickerCopy } from "./category-picker";

export type LeadFormCopy = {
  title: string;
  submitLabel: string;
  sending: string;
  transactional: string;
  marketing: string;
  emailLabel: string;
  emailPlaceholder: string;
  categoryLabel: string;
  categoryHint: string;
  optional: string;
  honeypotLabel: string;
  privacyLink: string;
  picker: CategoryPickerCopy;
};

type Props = {
  action: (state: LeadFormState, formData: FormData) => Promise<LeadFormState>;
  copy: LeadFormCopy;
  locale: Locale;
  /** Localized path of the privacy notice. */
  privacyHref: string;
};

export function LeadForm({ action, copy, locale, privacyHref }: Props) {
  const [state, formAction, pending] = useActionState(
    action,
    initialLeadFormState,
  );
  const errors = state.fieldErrors ?? {};
  const values = state.values ?? {};

  useEffect(() => {
    track({ event: "lead_form_view", locale });
  }, [locale]);

  return (
    <form
      action={formAction}
      noValidate
      aria-labelledby="lead-form-title"
      onSubmit={(e) => {
        const category = new FormData(e.currentTarget).get(
          LEAD_FORM_FIELDS.category,
        );
        track({
          event: "lead_form_submit",
          locale,
          category: typeof category === "string" && category ? category : null,
        });
      }}
      className="flex flex-col gap-5"
    >
      <input type="hidden" name={LOCALE_FIELD} value={locale} />
      <h2
        id="lead-form-title"
        className="font-display text-2xl font-bold tracking-tight text-navy-900"
      >
        {copy.title}
      </h2>

      {state.formError ? (
        <p
          role="alert"
          className="rounded-xl border border-bad-700 bg-neutral-100 px-4 py-3 text-sm font-medium text-bad-700"
        >
          {state.formError}
        </p>
      ) : null}

      <Field id="lead-email" label={copy.emailLabel} error={errors.email}>
        {({ describedBy, invalid }) => (
          <input
            id="lead-email"
            name={LEAD_FORM_FIELDS.email}
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            aria-required="true"
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            defaultValue={values.email}
            className={inputClass}
            placeholder={copy.emailPlaceholder}
          />
        )}
      </Field>

      <Field
        id="lead-category"
        label={copy.categoryLabel}
        optional={copy.optional}
        hint={copy.categoryHint}
        error={errors.category}
      >
        {({ describedBy, invalid }) => (
          <CategoryPicker
            id="lead-category"
            name={LEAD_FORM_FIELDS.category}
            defaultValue={
              values.category && values.categoryName
                ? { id: values.category, name: values.categoryName }
                : null
            }
            defaultText={values.category}
            describedBy={describedBy}
            invalid={invalid}
            copy={copy.picker}
          />
        )}
      </Field>

      <div className="flex items-start gap-3">
        <input
          id="lead-marketing"
          name={LEAD_FORM_FIELDS.marketingConsent}
          type="checkbox"
          defaultChecked={values.marketingConsent ?? false}
          className="mt-1 h-5 w-5 shrink-0 accent-navy-900"
        />
        <label htmlFor="lead-marketing" className="text-sm text-slate-500">
          {copy.marketing}
        </label>
      </div>

      {/* Honeypot: invisible to people and assistive technology; bots fill it. */}
      <div
        aria-hidden="true"
        className="absolute -left-[10000px] h-px w-px overflow-hidden"
      >
        <label htmlFor="lead-hp">{copy.honeypotLabel}</label>
        <input
          id="lead-hp"
          name={LEAD_FORM_FIELDS.honeypot}
          type="text"
          tabIndex={-1}
          autoComplete="off"
          defaultValue=""
        />
      </div>

      <Button
        type="submit"
        disabled={pending}
        aria-disabled={pending}
        className="w-full"
      >
        {pending ? copy.sending : copy.submitLabel}
      </Button>

      <p className="text-sm text-slate-500">
        {copy.transactional}{" "}
        <a
          href={privacyHref}
          className="font-medium text-navy-900 underline underline-offset-2"
        >
          {copy.privacyLink}
        </a>
        .
      </p>
    </form>
  );
}
