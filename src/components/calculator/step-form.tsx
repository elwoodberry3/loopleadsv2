"use client";

import {
  useActionState,
  useEffect,
  type ComponentProps,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import {
  CategoryPicker,
  type CategoryOption,
  type CategoryPickerCopy,
} from "@/components/landing/category-picker";
import { track } from "@/components/landing/analytics";
import {
  CALCULATOR_FIELDS,
  initialCalculatorFormState,
  type CalculatorField,
  type CalculatorFormState,
  type FieldStep,
} from "@/contracts/calculator";
import { LOCALE_FIELD, type Locale } from "@/contracts/locale";

type FieldCopy = { label: string; hint?: string; placeholder?: string };

export type StepFormCopy = {
  title: string;
  intro: string;
  optional: string;
  back: string;
  save: string;
  next: string;
  sending: string;
  saved: string;
  chooseState: string;
  fields: Record<CalculatorField, FieldCopy>;
  picker: CategoryPickerCopy;
};

type Props = {
  step: FieldStep;
  action: (
    state: CalculatorFormState,
    formData: FormData,
  ) => Promise<CalculatorFormState>;
  values: Partial<Record<CalculatorField, string>>;
  /** The saved business type (id and name), shown again on Back or after an error. */
  selectedCategory: CategoryOption | null;
  states: readonly { code: string; name: string }[];
  copy: StepFormCopy;
  locale: Locale;
};

const OPTIONAL: ReadonlySet<CalculatorField> = new Set([
  "website",
  "streetAddress",
  "serviceArea",
]);

/**
 * One calculator step. A plain form post (works without JavaScript). Next is first in
 * the source so pressing Enter means "Next"; the footer shows Back, Save, Next.
 */
export function StepForm({
  step,
  action,
  values: saved,
  selectedCategory,
  states,
  copy,
  locale,
}: Props) {
  const [state, formAction, pending] = useActionState(
    action,
    initialCalculatorFormState,
  );
  const errors = state.fieldErrors ?? {};
  const values = { ...saved, ...state.values };
  const fieldsKey = JSON.stringify([state.status, state.values ?? null]);

  useEffect(() => {
    if (step === "business") track({ event: "calculator_started", locale });
  }, [step, locale]);
  useEffect(() => {
    if (state.status === "saved")
      track({ event: "calculator_progress_saved", locale, step });
  }, [state, locale, step]);

  const field = (
    name: CalculatorField,
    control: (p: ControlProps) => ReactNode,
  ) => {
    const id = `calc-${name}`;
    const c = copy.fields[name];
    return (
      <Field
        id={id}
        label={c.label}
        hint={c.hint}
        optional={OPTIONAL.has(name) ? copy.optional : undefined}
        error={errors[name]}
      >
        {({ describedBy, invalid }) =>
          control({
            id,
            name: CALCULATOR_FIELDS[name],
            describedBy,
            invalid,
            defaultValue: values[name] ?? "",
            placeholder: c.placeholder,
          })
        }
      </Field>
    );
  };

  return (
    <form
      action={formAction}
      noValidate
      aria-labelledby="calc-step-title"
      className="flex flex-col gap-5"
    >
      <input type="hidden" name={LOCALE_FIELD} value={locale} />
      <input type="hidden" name={CALCULATOR_FIELDS.step} value={step} />
      <div>
        <h1
          id="calc-step-title"
          className="font-display text-2xl font-extrabold tracking-tight text-navy-900 sm:text-3xl"
        >
          {copy.title}
        </h1>
        <p className="mt-2 text-slate-500">{copy.intro}</p>
      </div>

      {state.formError ? (
        <p
          role="alert"
          className="rounded-xl border border-bad-700 bg-neutral-100 px-4 py-3 text-sm font-medium text-bad-700"
        >
          {state.formError}
        </p>
      ) : null}
      {state.status === "saved" ? (
        <p
          role="status"
          className="rounded-xl border border-good-700 bg-neutral-100 px-4 py-3 text-sm font-medium text-good-700"
        >
          {copy.saved}
        </p>
      ) : null}

      {/*
        Rebuilt after every server response: React resets a form after its action, and a
        <select> or the category combobox only take their default value when mounted.
      */}
      <div key={fieldsKey} className="flex flex-col gap-5">
        {step === "business" ? (
          <>
            {field("businessName", (p) => (
              <TextInput {...p} autoComplete="organization" required />
            ))}
            {field("website", (p) => (
              <TextInput {...p} type="url" inputMode="url" autoComplete="url" />
            ))}
          </>
        ) : null}

        {step === "location" ? (
          <>
            {field("streetAddress", (p) => (
              <TextInput {...p} autoComplete="street-address" />
            ))}
            {field("city", (p) => (
              <TextInput {...p} autoComplete="address-level2" required />
            ))}
            <div className="grid gap-5 sm:grid-cols-2">
              {field("region", (p) => (
                <select
                  id={p.id}
                  name={p.name}
                  defaultValue={p.defaultValue}
                  autoComplete="address-level1"
                  required
                  aria-required="true"
                  aria-describedby={p.describedBy}
                  aria-invalid={p.invalid || undefined}
                  className={inputClass}
                >
                  <option value="">{copy.chooseState}</option>
                  {states.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.name}
                    </option>
                  ))}
                </select>
              ))}
              {field("postalCode", (p) => (
                <TextInput
                  {...p}
                  inputMode="numeric"
                  autoComplete="postal-code"
                  required
                />
              ))}
            </div>
          </>
        ) : null}

        {step === "service" ? (
          <>
            {field("category", (p) => (
              <CategoryPicker
                id={p.id}
                name={p.name}
                defaultValue={
                  state.categoryName && p.defaultValue
                    ? { id: p.defaultValue, name: state.categoryName }
                    : selectedCategory && p.defaultValue === selectedCategory.id
                      ? selectedCategory
                      : null
                }
                defaultText={p.defaultValue}
                describedBy={p.describedBy}
                invalid={p.invalid}
                copy={copy.picker}
              />
            ))}
            {field("serviceArea", (p) => (
              <TextInput {...p} />
            ))}
          </>
        ) : null}
      </div>

      {/* Sticky on phones so the actions stay in reach. Next first in source order. */}
      <div className="sticky bottom-0 -mx-5 mt-2 flex flex-row-reverse flex-wrap items-center gap-3 border-t border-neutral-200 bg-neutral-0 px-5 py-4 sm:static sm:mx-0 sm:border-0 sm:px-0 sm:py-0">
        <Button
          type="submit"
          name={CALCULATOR_FIELDS.intent}
          value="next"
          disabled={pending}
          aria-disabled={pending}
          className="basis-full sm:basis-auto"
        >
          {pending ? copy.sending : copy.next}
        </Button>
        <Button
          type="submit"
          variant="secondary"
          name={CALCULATOR_FIELDS.intent}
          value="save"
          disabled={pending}
          className="flex-1 sm:flex-none"
        >
          {copy.save}
        </Button>
        {step !== "business" ? (
          <Button
            type="submit"
            variant="secondary"
            name={CALCULATOR_FIELDS.intent}
            value="back"
            disabled={pending}
            className="flex-1 sm:mr-auto sm:flex-none"
          >
            {copy.back}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

type ControlProps = {
  id: string;
  name: string;
  describedBy: string | undefined;
  invalid: boolean;
  defaultValue: string;
  placeholder?: string;
};

function TextInput({
  describedBy,
  invalid,
  required,
  ...rest
}: ControlProps & ComponentProps<"input">) {
  return (
    <input
      type="text"
      {...rest}
      required={required}
      aria-required={required || undefined}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      className={inputClass}
    />
  );
}
