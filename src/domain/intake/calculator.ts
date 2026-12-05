import {
  CALCULATOR_STEPS,
  STEP_SCHEMAS,
  draftToInput,
  type CalculatorDraft,
  type CalculatorStep,
  type FieldStep,
} from "@/contracts/calculator";

/** Pure step navigation for the calculator. No I/O. */

export function nextStep(step: CalculatorStep): CalculatorStep {
  const i = CALCULATOR_STEPS.indexOf(step);
  return CALCULATOR_STEPS[Math.min(i + 1, CALCULATOR_STEPS.length - 1)]!;
}

export function previousStep(step: CalculatorStep): CalculatorStep {
  const i = CALCULATOR_STEPS.indexOf(step);
  return CALCULATOR_STEPS[Math.max(i - 1, 0)]!;
}

/** Whether a field step's saved values are valid right now. */
export function isStepValid(step: FieldStep, draft: CalculatorDraft): boolean {
  return STEP_SCHEMAS[step].safeParse(draftToInput(draft)).success;
}

/** The first step that still needs input; "review" when every field step is valid. */
export function firstIncompleteStep(draft: CalculatorDraft): CalculatorStep {
  for (const step of CALCULATOR_STEPS) {
    if (step === "review") return step;
    if (!isStepValid(step, draft)) return step;
  }
  return "review";
}

/**
 * Which step to show. A requested step is allowed if every earlier field step is valid,
 * so nobody can skip ahead to review with missing details; otherwise the first step that
 * needs input is shown. Without a request, the saved step is used under the same rule.
 */
export function resolveStep(
  requested: CalculatorStep | null,
  saved: CalculatorStep,
  draft: CalculatorDraft,
): CalculatorStep {
  const limit = CALCULATOR_STEPS.indexOf(firstIncompleteStep(draft));
  const wanted = requested ?? saved;
  return CALCULATOR_STEPS.indexOf(wanted) <= limit
    ? wanted
    : CALCULATOR_STEPS[limit]!;
}

/** Step state for the stepper: done, current or upcoming. */
export function stepStates(
  current: CalculatorStep,
  draft: CalculatorDraft,
): { step: CalculatorStep; state: "done" | "current" | "upcoming" }[] {
  return CALCULATOR_STEPS.map((step) => ({
    step,
    state:
      step === current
        ? "current"
        : step !== "review" && isStepValid(step, draft)
          ? "done"
          : "upcoming",
  }));
}
