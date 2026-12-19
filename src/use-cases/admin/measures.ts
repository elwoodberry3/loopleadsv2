import "server-only";
import { APP_EVENTS } from "@/contracts/events";
import { leadershipMeasures, type Rate } from "@/domain/measures";

export type { Rate };
import { ownerEmails } from "@/server/config";
import {
  eventMeasures,
  funnelMeasures,
  generationLatency,
} from "@/server/events/store";
import type { Account } from "@/use-cases/accounts/auth";

export const MEASURE_WINDOWS = [7, 30, 90] as const;
export type MeasureWindow = (typeof MEASURE_WINDOWS)[number];

/** Only the emails in OWNER_EMAILS may see measures (S8); everyone else gets "not found". */
export function isOwner(account: Account): boolean {
  return ownerEmails().includes(account.email.toLowerCase());
}

/** Counts, leadership rates and delivery times for the last `days` days. */
export async function getMeasures(days: MeasureWindow, now = new Date()) {
  const from = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const [rows, funnel, latency] = await Promise.all([
    eventMeasures(from, now),
    funnelMeasures(from, now),
    generationLatency(from, now),
  ]);
  const counts = APP_EVENTS.map((name) => ({
    name,
    events: rows
      .filter((r) => r.name === name)
      .reduce((n, r) => n + r.events, 0),
  }));
  return {
    from,
    to: now,
    counts,
    rates: leadershipMeasures(funnel),
    latency,
  };
}
