/**
 * Pure helpers for the period and filter sheets (custom date range, amount
 * inputs, period equality). Framework-free so Vitest can load it.
 */
import { resolvePeriod, type Period } from "../../filters/period";
import { dhakaDay } from "./groupByDay";

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real calendar date written as YYYY-MM-DD. */
export function isValidYmd(s: string): boolean {
  if (!YMD.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

export type CustomRangeResult =
  | { ok: true; period: Extract<Period, { kind: "custom" }> }
  | { ok: false; field: "from" | "to"; error: string };

/** Validate two typed dates into a custom period; swaps them if `to` is before `from`. */
export function parseCustomRange(fromText: string, toText: string): CustomRangeResult {
  const from = fromText.trim();
  const to = toText.trim();
  if (!isValidYmd(from)) return { ok: false, field: "from", error: "Use a real date, YYYY-MM-DD" };
  if (!isValidYmd(to)) return { ok: false, field: "to", error: "Use a real date, YYYY-MM-DD" };
  // YYYY-MM-DD compares correctly as a string.
  const [a, b] = from <= to ? [from, to] : [to, from];
  return { ok: true, period: { kind: "custom", from: a, to: b } };
}

/** Inclusive Dhaka YYYY-MM-DD bounds of a period; null when unbounded. */
export function periodToYmdRange(
  p: Period,
  now: Date = new Date(),
): { from: string; to: string } | null {
  const r = resolvePeriod(p, now);
  if (!r.from || !r.to) return null;
  return { from: dhakaDay(r.from), to: dhakaDay(new Date(Date.parse(r.to) - 1).toISOString()) };
}

/** Two periods cover the same instants (e.g. thisMonth and that month). */
export function samePeriod(a: Period, b: Period, now: Date = new Date()): boolean {
  const ra = resolvePeriod(a, now);
  const rb = resolvePeriod(b, now);
  return ra.from === rb.from && ra.to === rb.to;
}

/** Amount field text → number, or undefined when empty / unparseable. */
export function parseAmountInput(text: string): number | undefined {
  const cleaned = text.replace(/[^0-9.]/g, "");
  if (cleaned === "") return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}
