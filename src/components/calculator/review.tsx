"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { track } from "@/components/landing/analytics";
import {
  initialCalculatorFormState,
  type CalculatorFormState,
} from "@/contracts/calculator";
import { LOCALE_FIELD, type Locale } from "@/contracts/locale";

type Props = {
  action: (
    state: CalculatorFormState,
    formData: FormData,
  ) => Promise<CalculatorFormState>;
  locale: Locale;
  copy: { submit: string; sending: string };
};

/** Review step submit. Double clicks are harmless: the server keeps one request per session. */
export function ReviewSubmit({ action, locale, copy }: Props) {
  const [state, formAction, pending] = useActionState(
    action,
    initialCalculatorFormState,
  );
  return (
    <form
      action={formAction}
      onSubmit={() => track({ event: "calculator_completed", locale })}
      className="flex flex-col gap-4"
    >
      <input type="hidden" name={LOCALE_FIELD} value={locale} />
      {state.formError ? (
        <p
          role="alert"
          className="rounded-xl border border-bad-700 bg-neutral-100 px-4 py-3 text-sm font-medium text-bad-700"
        >
          {state.formError}
        </p>
      ) : null}
      <Button
        type="submit"
        disabled={pending}
        aria-disabled={pending}
        className="w-full sm:w-auto"
      >
        {pending ? copy.sending : copy.submit}
      </Button>
    </form>
  );
}
