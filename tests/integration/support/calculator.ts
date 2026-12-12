import { expect } from "vitest";
import {
  saveCalculatorStep,
  submitCalculator,
} from "@/use-cases/intake/calculator";
import { submit, uniqueEmail } from "./funnel";

/** A submitted calculator session; returns its cookie token and queued scan id. */
export async function submittedSession() {
  const lead = await submit({ email: uniqueEmail("Scan"), category: "hvac" });
  if (lead.kind !== "accepted") throw new Error(lead.kind);
  const token = lead.sessionToken;
  for (const form of [
    {
      step: "business",
      intent: "next",
      businessName: "Scan Test Heating & Air",
      website: "",
    },
    {
      step: "location",
      intent: "next",
      streetAddress: "",
      city: "Frisco",
      region: "TX",
      postalCode: "75034",
    },
    { step: "service", intent: "next", category: "hvac", serviceArea: "" },
  ])
    expect((await saveCalculatorStep(token, form)).kind).toBe("go");
  const r = await submitCalculator(token);
  if (r.kind !== "submitted" || !r.scanRunId) throw new Error("not submitted");
  return { token, scanRunId: r.scanRunId };
}
