/**
 * Pure Insights view model: total + change vs the previous period, average per
 * day, biggest day, a zero-filled trend series (daily, or weekly above 45
 * days) and a category breakdown with per-category change. Framework-free so
 * it runs under the Node test run (no react-native / expo imports).
 */
import { resolvePeriod, type Period } from "../../filters/period";
import { DAY_MS, dayToYmd, deltaPct, dhakaDayNumber, ymdToDay, type Summary } from "../shared/spend";

export type { Summary };

/** Ranges longer than this chart one bar per week instead of per day. */
export const WEEKLY_THRESHOLD_DAYS = 45;
/** Named category rows before the rest fold into one "Other" row. */
export const MAX_CATEGORY_ROWS = 8;
/** Key of the folded row; cannot collide with a real category key. */
export const OTHER_ROW_KEY = "__other__";

export type Bucket = "day" | "week";

export interface TrendBucket {
  /** First day of the bucket, Dhaka YYYY-MM-DD. */
  day: string;
  /** Last day of the bucket (inclusive); equals `day` for daily buckets. */
  endDay: string;
  total: number;
}

export interface CategoryInsight {
  key: string;
  total: number;
  /** 0..1 of the period total. */
  share: number;
  /** Rounded % change vs the previous period; null when there is nothing to compare. */
  deltaPct: number | null;
  /** Spent now, nothing in the previous period. */
  isNew: boolean;
  /** The folded tail: an aggregate, not a category. Never filterable. */
  isOther?: boolean;
  /** How many categories the Other row holds. */
  otherCount?: number;
}

export interface Insights {
  total: number;
  count: number;
  currency: string;
  deltaPct: number | null;
  avgPerDay: number;
  biggestDay: { day: string; total: number } | null;
  categories: CategoryInsight[];
  daily: TrendBucket[];
  bucket: Bucket;
}

/**
 * Charted day range [start, endEx) as Dhaka day numbers. Runs to today for an
 * open period (later if data is future-dated), the full length for a closed
 * one; "all" starts at the first expense. Null when there is nothing to chart.
 */
function chartRange(
  period: Period,
  dataDays: number[],
  now: Date,
): { start: number; endEx: number } | null {
  const r = resolvePeriod(period, now);
  const today = dhakaDayNumber(now);
  const first = dataDays[0];
  const last = dataDays[dataDays.length - 1];
  const start = r.from ? dhakaDayNumber(new Date(r.from)) : first;
  if (start === undefined) return null;
  const periodEndEx = r.to ? dhakaDayNumber(new Date(r.to)) : Infinity;
  const endEx = Math.min(periodEndEx, Math.max(today + 1, last === undefined ? 0 : last + 1));
  return endEx > start ? { start, endEx } : null;
}

function buildCategories(cur: Summary, prev: Summary | null): CategoryInsight[] {
  const cats = cur.byCategory.filter((c) => c.total > 0).sort((a, b) => b.total - a.total);
  const sum = cats.reduce((s, c) => s + c.total, 0);
  if (sum <= 0) return [];

  const prevByKey = new Map<string, number>();
  for (const c of prev?.byCategory ?? []) {
    prevByKey.set(c.key, (prevByKey.get(c.key) ?? 0) + c.total);
  }
  const row = (key: string, total: number, prevTotal: number): CategoryInsight => ({
    key,
    total,
    share: total / sum,
    deltaPct: prev ? deltaPct(total, prevTotal) : null,
    isNew: prev !== null && prevTotal <= 0,
  });

  const head = cats.slice(0, MAX_CATEGORY_ROWS);
  const tail = cats.slice(MAX_CATEGORY_ROWS);
  const out = head.map((c) => row(c.key, c.total, prevByKey.get(c.key) ?? 0));
  if (tail.length > 0) {
    const total = tail.reduce((s, c) => s + c.total, 0);
    const prevTotal = tail.reduce((s, c) => s + (prevByKey.get(c.key) ?? 0), 0);
    out.push({ ...row(OTHER_ROW_KEY, total, prevTotal), isOther: true, otherCount: tail.length });
  }
  return out;
}

export function buildInsights(
  cur: Summary,
  prev: Summary | null,
  period: Period,
  now: Date = new Date(),
): Insights {
  const byDay = new Map<number, number>();
  for (const d of cur.daily) {
    if (d.total <= 0) continue;
    const n = ymdToDay(d.day);
    byDay.set(n, (byDay.get(n) ?? 0) + d.total);
  }
  const dataDays = [...byDay.keys()].sort((a, b) => a - b);

  let biggestDay: Insights["biggestDay"] = null;
  for (const n of dataDays) {
    const total = byDay.get(n)!;
    if (!biggestDay || total > biggestDay.total) biggestDay = { day: dayToYmd(n), total };
  }

  const range = chartRange(period, dataDays, now);
  const days = range ? range.endEx - range.start : 0;
  const bucket: Bucket = days > WEEKLY_THRESHOLD_DAYS ? "week" : "day";
  const size = bucket === "week" ? 7 : 1;

  const daily: TrendBucket[] = [];
  if (range) {
    for (let s = range.start; s < range.endEx; s += size) {
      const e = Math.min(s + size, range.endEx);
      let total = 0;
      for (let n = s; n < e; n++) total += byDay.get(n) ?? 0;
      daily.push({ day: dayToYmd(s), endDay: dayToYmd(e - 1), total });
    }
  }

  return {
    total: cur.total,
    count: cur.count,
    currency: cur.currency,
    deltaPct: prev ? deltaPct(cur.total, prev.total) : null,
    avgPerDay: cur.total > 0 && days > 0 ? cur.total / days : 0,
    biggestDay,
    categories: buildCategories(cur, prev),
    daily,
    bucket,
  };
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parts(ymd: string): { d: number; m: string; w: string } {
  const date = new Date(ymdToDay(ymd) * DAY_MS);
  return {
    d: date.getUTCDate(),
    m: MONTH_SHORT[date.getUTCMonth()]!,
    w: WEEKDAYS[date.getUTCDay()]!,
  };
}

/** "14 Dec" */
export function shortDate(ymd: string): string {
  const p = parts(ymd);
  return `${p.d} ${p.m}`;
}

/** "Mon 14 Dec" */
export function dayLabel(ymd: string): string {
  const p = parts(ymd);
  return `${p.w} ${p.d} ${p.m}`;
}

/** A bar's name: the day, or the week's day range. */
export function bucketLabel(b: TrendBucket, bucket: Bucket): string {
  if (bucket === "day" || b.day === b.endDay) return dayLabel(b.day);
  const a = parts(b.day);
  const z = parts(b.endDay);
  return a.m === z.m ? `${a.d} – ${z.d} ${z.m}` : `${a.d} ${a.m} – ${z.d} ${z.m}`;
}
