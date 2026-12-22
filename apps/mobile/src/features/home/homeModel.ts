/**
 * Pure Home view model: hero total + delta, top categories with shares,
 * sparkline series, avg per day and the greeting. Framework-free so it runs
 * under the Node test run (no react-native / expo imports).
 */
import type { ExpenseSummaryResponse } from "@expense/shared";
import { DHAKA_OFFSET_MS, type MonthKey, type Period } from "../../filters/period";

/** Shape returned by `summarize(f)` in db/expenses.ts. */
export type Summary = ExpenseSummaryResponse;

export interface TopCategory {
  key: string;
  total: number;
  /** 0..1 of the period total. */
  share: number;
  /** The aggregated tail: an aggregate, not a real category. */
  isOther?: boolean;
}

export interface HomeModel {
  total: number;
  /** Rounded % change vs the previous period; null when previous is 0. */
  deltaPct: number | null;
  /** Largest first, at most TOP_N named + one "Other". */
  topCategories: TopCategory[];
  dailySpark: number[];
}

export const TOP_N = 4;
export const OTHER_KEY = "Other";
export const SPARK_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

function dhakaDayNumber(now: Date): number {
  return Math.floor((now.getTime() + DHAKA_OFFSET_MS) / DAY_MS);
}

function ymd(dayNumber: number): string {
  return new Date(dayNumber * DAY_MS).toISOString().slice(0, 10);
}

function ymdToDay(s: string): number {
  const [y, m, d] = s.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

/** Day number of the last day of a month (Dhaka calendar). */
function lastDayOfMonth(m: MonthKey): number {
  return Date.UTC(m.year, m.month, 1) / DAY_MS - 1;
}

function daysInMonth(m: MonthKey): number {
  return new Date(Date.UTC(m.year, m.month, 0)).getUTCDate();
}

/** Zero-filled series of `days` values ending on `endDay` (YYYY-MM-DD, inclusive). */
export function buildSpark(
  daily: Summary["daily"],
  endDay: string,
  days: number = SPARK_DAYS,
): number[] {
  const end = ymdToDay(endDay);
  const start = end - (days - 1);
  const out = new Array<number>(days).fill(0);
  for (const d of daily) {
    const n = ymdToDay(d.day);
    if (n >= start && n <= end) out[n - start] = (out[n - start] ?? 0) + d.total;
  }
  return out;
}

/**
 * Last `days` Dhaka days ending today, or on the month's last day for a past
 * month. Returned as a custom Period ready for a FilterState.
 */
export function sparkPeriod(
  month: MonthKey,
  now: Date = new Date(),
  days: number = SPARK_DAYS,
): { period: Period; endDay: string } {
  const end = Math.min(dhakaDayNumber(now), lastDayOfMonth(month));
  const endDay = ymd(end);
  return { period: { kind: "custom", from: ymd(end - (days - 1)), to: endDay }, endDay };
}

export function buildHomeModel(
  current: Summary,
  previous: Summary,
  spark?: { summary: Summary; endDay: string; days?: number },
): HomeModel {
  const total = current.total;
  const deltaPct =
    previous.total > 0 ? Math.round(((total - previous.total) / previous.total) * 100) : null;

  const cats = current.byCategory
    .filter((c) => c.total > 0)
    .sort((a, b) => b.total - a.total);
  const sum = cats.reduce((s, c) => s + c.total, 0);
  const topCategories: TopCategory[] = [];
  if (sum > 0) {
    const head = cats.length > TOP_N ? cats.slice(0, TOP_N) : cats;
    for (const c of head) topCategories.push({ key: c.key, total: c.total, share: c.total / sum });
    if (cats.length > TOP_N) {
      const rest = cats.slice(TOP_N).reduce((s, c) => s + c.total, 0);
      topCategories.push({ key: OTHER_KEY, total: rest, share: rest / sum, isOther: true });
    }
  }

  const dailySpark = spark
    ? buildSpark(spark.summary.daily, spark.endDay, spark.days)
    : current.daily.map((d) => d.total);

  return { total, deltaPct, topCategories, dailySpark };
}

/**
 * Average spend per day in `month`: divided by days elapsed so far for the
 * current month (today counts), the full length for a past month, 0 ahead.
 */
export function avgPerDay(total: number, month: MonthKey, now: Date = new Date()): number {
  if (total <= 0) return 0;
  const today = dhakaDayNumber(now);
  const first = Date.UTC(month.year, month.month - 1, 1) / DAY_MS;
  if (today < first) return 0;
  const elapsed = Math.min(today - first + 1, daysInMonth(month));
  return total / elapsed;
}

/** "Good morning/afternoon/evening" by the Dhaka hour. */
export function greetingFor(now: Date = new Date()): string {
  const h = new Date(now.getTime() + DHAKA_OFFSET_MS).getUTCHours();
  if (h >= 5 && h < 12) return "Good morning";
  if (h >= 12 && h < 17) return "Good afternoon";
  return "Good evening";
}

/** Display name for a category key; never empty. */
export function categoryLabel(key: string): string {
  const t = key.trim();
  return t === "" || t === "undefined" || t === "null" ? "Uncategorized" : t;
}
