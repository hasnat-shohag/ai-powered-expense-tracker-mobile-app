/**
 * Pure helpers shared by the Home and Insights view models. Framework-free so
 * they run under the Node test run (no react-native / expo imports).
 */
import type { ExpenseSummaryResponse } from "@expense/shared";
import { DHAKA_OFFSET_MS } from "../../filters/period";

/** Shape returned by `summarize(f)` in db/expenses.ts. */
export type Summary = ExpenseSummaryResponse;

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Dhaka-local day number (days since the epoch of the Dhaka calendar date). */
export function dhakaDayNumber(at: Date): number {
  return Math.floor((at.getTime() + DHAKA_OFFSET_MS) / DAY_MS);
}

/** Day number → YYYY-MM-DD. */
export function dayToYmd(dayNumber: number): string {
  return new Date(dayNumber * DAY_MS).toISOString().slice(0, 10);
}

/** YYYY-MM-DD → day number. */
export function ymdToDay(s: string): number {
  const [y, m, d] = s.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

/** Rounded % change from `previous` to `current`; null when there is nothing to compare. */
export function deltaPct(current: number, previous: number | null | undefined): number | null {
  if (previous === null || previous === undefined || previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** Display name for a category key; never empty. */
export function categoryLabel(key: string): string {
  const t = key.trim();
  if (t === "" || t === "undefined" || t === "null") return "Uncategorized";
  return t.charAt(0).toUpperCase() + t.slice(1);
}
