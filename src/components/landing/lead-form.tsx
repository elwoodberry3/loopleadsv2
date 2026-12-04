"use client";

import Link from "next/link";
import { useActionState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import {
  LEAD_FORM_FIELDS,
  initialLeadFormState,
  type LeadFormState,
} from "@/contracts/lead-form";
import { track } from "./analytics";
import { CategoryPicker, type CategoryOption } from "./category-picker";

export type LeadFormCopy = {
  title: string;
  submitLabel: string;
  transactional: string;
  marketing: string;
};

type Props = {
  action: (state: LeadFormState, formData: FormData) => Promise<LeadFormState>;
  categories: readonly CategoryOption[];
  copy: LeadFormCopy;
};

export function LeadForm({ action, categories, copy }: Props) {
  const [state, formAction, pending] = useActionState(
    action,
    initialLeadFormState,
  );
  const errors = state.fieldErrors ?? {};
  const values = state.values ?? {};

  useEffect(() => {
    track({ event: "lead_form_view" });
  }, []);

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
          category: typeof category === "string" && category ? category : null,
        });
      }}
      className="flex flex-col gap-5"
    >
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

      <Field id="lead-email" label="Email" error={errors.email}>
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
            placeholder="you@yourbusiness.com"
          />
        )}
      </Field>

      <Field
        id="lead-category"
        label="Type of business"
        optional
        hint="Helps us ask the questions your customers ask."
        error={errors.category}
      >
        {({ describedBy, invalid }) => (
          <CategoryPicker
            id="lead-category"
            name={LEAD_FORM_FIELDS.category}
            options={categories}
            defaultValue={values.category}
            describedBy={describedBy}
            invalid={invalid}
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
        <label htmlFor="lead-hp">Leave this field empty</label>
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
        {pending ? "Sending…" : copy.submitLabel}
      </Button>

      <p className="text-sm text-slate-500">
        {copy.transactional}{" "}
        <Link
          href="/privacy"
          className="font-medium text-navy-900 underline underline-offset-2"
        >
          Privacy notice
        </Link>
        .
      </p>
    </form>
  );
}
