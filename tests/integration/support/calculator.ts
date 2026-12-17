import { expect } from "vitest";
import {
  saveCalculatorStep,
  submitCalculator,
} from "@/use-cases/intake/calculator";
import type { SubmitLeadContext } from "@/use-cases/intake/submit-lead";
import { submit, uniqueEmail, uniqueZip } from "./funnel";

/** Fills the calculator for a new funnel session and submits it; returns the raw result. */
export async function fillAndSubmit(
  opts: {
    email?: string;
    businessName?: string;
    zip?: string;
    /** Use this calculator session instead of a new landing submission. */
    token?: string;
    lead?: Partial<SubmitLeadContext>;
  } = {},
) {
  const email = opts.email ?? uniqueEmail("Scan");
  let token = opts.token;
  if (!token) {
    const lead = await submit({ email, category: "hvac" }, opts.lead);
    if (lead.kind !== "accepted") throw new Error(lead.kind);
    token = lead.sessionToken;
  }
  for (const form of [
    {
      step: "business",
      intent: "next",
      businessName: opts.businessName ?? "Scan Test Heating & Air",
      website: "",
    },
    {
      step: "location",
      intent: "next",
      streetAddress: "",
      city: "Frisco",
      region: "TX",
      postalCode: opts.zip ?? uniqueZip(),
    },
    { step: "service", intent: "next", category: "hvac", serviceArea: "" },
  ])
    expect((await saveCalculatorStep(token, form)).kind).toBe("go");
  return { email, token, result: await submitCalculator(token) };
}

/** A submitted calculator session; returns its cookie token and queued scan id. */
export async function submittedSession() {
  const { token, result } = await fillAndSubmit();
  if (result.kind !== "submitted" || !result.scanRunId)
    throw new Error("not submitted");
  return { token, scanRunId: result.scanRunId };
}
