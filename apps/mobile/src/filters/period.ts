/**
 * Pure, framework-free period engine (Asia/Dhaka, fixed +06:00). Shared by
 * Activity, Insights and Ask. Must not import expo-* or react-native.
 */

/** Asia/Dhaka is a fixed +06:00 offset (no DST). Display + month math use it. */
export const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** {year, month} where month is 1–12, interpreted in Asia/Dhaka local time. */
export interface MonthKey {
  year: number;
  month: number;
}

/** UTC [start, end) instants bounding a Dhaka-local calendar month. */
export function monthRangeUtc(m: MonthKey): { start: string; end: string } {
  const startMs = Date.UTC(m.year, m.month - 1, 1) - DHAKA_OFFSET_MS;
  const endMs = Date.UTC(m.year, m.month, 1) - DHAKA_OFFSET_MS;
  return { start: new Date(startMs).toISOString(), end: new Date(endMs).toISOString() };
}

/** The current Dhaka-local calendar month. */
export function currentMonthKey(now: Date = new Date()): MonthKey {
  const dhaka = new Date(now.getTime() + DHAKA_OFFSET_MS);
  return { year: dhaka.getUTCFullYear(), month: dhaka.getUTCMonth() + 1 };
}

/** The month before `m`, rolling the year at the January boundary. */
export function previousMonth(m: MonthKey): MonthKey {
  return m.month === 1
    ? { year: m.year - 1, month: 12 }
    : { year: m.year, month: m.month - 1 };
}

export type Period =
  | { kind: "thisMonth" }
  | { kind: "lastMonth" }
  | { kind: "month"; year: number; month: number } // 1–12
  | { kind: "last7" }
  | { kind: "last30" }
  | { kind: "last90" }
  | { kind: "thisYear" }
  | { kind: "year"; year: number }
  | { kind: "all" }
  | { kind: "custom"; from: string; to: string }; // Dhaka-local YYYY-MM-DD, inclusive

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const ROLLING_DAYS = { last7: 7, last30: 30, last90: 90 } as const;

/** Dhaka-local day number (days since epoch of the Dhaka calendar date). */
function dhakaDayNumber(now: Date): number {
  return Math.floor((now.getTime() + DHAKA_OFFSET_MS) / DAY_MS);
}

/** UTC ISO of Dhaka midnight at the start of the given Dhaka day number. */
function dayStartIso(dayNumber: number): string {
  return new Date(dayNumber * DAY_MS - DHAKA_OFFSET_MS).toISOString();
}

function ymdToDayNumber(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

function dayNumberToYmd(dayNumber: number): string {
  return new Date(dayNumber * DAY_MS).toISOString().slice(0, 10);
}

/** Resolve a period to UTC ISO bounds, [from, to). Null = unbounded. */
export function resolvePeriod(
  p: Period,
  now: Date = new Date(),
): { from: string | null; to: string | null } {
  switch (p.kind) {
    case "thisMonth": {
      const r = monthRangeUtc(currentMonthKey(now));
      return { from: r.start, to: r.end };
    }
    case "lastMonth": {
      const r = monthRangeUtc(previousMonth(currentMonthKey(now)));
      return { from: r.start, to: r.end };
    }
    case "month": {
      const r = monthRangeUtc({ year: p.year, month: p.month });
      return { from: r.start, to: r.end };
    }
    case "last7":
    case "last30":
    case "last90": {
      const today = dhakaDayNumber(now);
      return {
        from: dayStartIso(today - (ROLLING_DAYS[p.kind] - 1)),
        to: dayStartIso(today + 1),
      };
    }
    case "thisYear":
    case "year": {
      const year = p.kind === "year" ? p.year : currentMonthKey(now).year;
      return {
        from: new Date(Date.UTC(year, 0, 1) - DHAKA_OFFSET_MS).toISOString(),
        to: new Date(Date.UTC(year + 1, 0, 1) - DHAKA_OFFSET_MS).toISOString(),
      };
    }
    case "all":
      return { from: null, to: null };
    case "custom":
      return {
        from: dayStartIso(ymdToDayNumber(p.from)),
        to: dayStartIso(ymdToDayNumber(p.to) + 1),
      };
  }
}

/** Same-length period immediately before `p`; null for "all". */
export function previousPeriod(p: Period, now: Date = new Date()): Period | null {
  switch (p.kind) {
    case "thisMonth": {
      const m = previousMonth(currentMonthKey(now));
      return { kind: "month", ...m };
    }
    case "lastMonth": {
      const m = previousMonth(previousMonth(currentMonthKey(now)));
      return { kind: "month", ...m };
    }
    case "month":
      return { kind: "month", ...previousMonth({ year: p.year, month: p.month }) };
    case "last7":
    case "last30":
    case "last90": {
      const n = ROLLING_DAYS[p.kind];
      const fromDay = dhakaDayNumber(now) - (n - 1);
      return {
        kind: "custom",
        from: dayNumberToYmd(fromDay - n),
        to: dayNumberToYmd(fromDay - 1),
      };
    }
    case "thisYear":
      return { kind: "year", year: currentMonthKey(now).year - 1 };
    case "year":
      return { kind: "year", year: p.year - 1 };
    case "all":
      return null;
    case "custom": {
      const fromDay = ymdToDayNumber(p.from);
      const n = ymdToDayNumber(p.to) - fromDay + 1;
      return {
        kind: "custom",
        from: dayNumberToYmd(fromDay - n),
        to: dayNumberToYmd(fromDay - 1),
      };
    }
  }
}

/**
 * The baseline a period's total is fairly compared with. For an open period
 * (one containing `now`) that is the same number of elapsed Dhaka days from
 * the start of the previous period (today counts), clamped to its length; a
 * closed period compares with the whole previous one. `partial` is true when
 * the baseline is cut short; `full` is the whole previous period (for labels).
 * Null for "all".
 */
export function comparableWindow(
  p: Period,
  now: Date = new Date(),
): { period: Period; partial: boolean; full: Period } | null {
  const prev = previousPeriod(p, now);
  if (!prev) return null;
  const closed = { period: prev, partial: false, full: prev };
  const r = resolvePeriod(p, now);
  const pr = resolvePeriod(prev, now);
  if (!r.from || !r.to || !pr.from || !pr.to) return closed;
  const t = now.getTime();
  if (t < Date.parse(r.from) || t >= Date.parse(r.to)) return closed;
  const startDay = dhakaDayNumber(new Date(r.from));
  const elapsed = dhakaDayNumber(now) - startDay + 1;
  const prevStart = dhakaDayNumber(new Date(pr.from));
  const prevLen = dhakaDayNumber(new Date(pr.to)) - prevStart;
  if (elapsed >= prevLen) return closed;
  return {
    period: { kind: "custom", from: dayNumberToYmd(prevStart), to: dayNumberToYmd(prevStart + elapsed - 1) },
    partial: true,
    full: prev,
  };
}

/** Caption name for a baseline: "Nov", or "the same days in Nov" when cut short. */
export function comparedWithLabel(name: string, partial: boolean): string {
  return partial ? `the same days in ${name}` : name;
}

function parseYmd(ymd: string): { y: number; m: number; d: number } {
  const [y, m, d] = ymd.split("-").map(Number) as [number, number, number];
  return { y, m, d };
}

/** Human label, fixed English names (Hermes Intl support is partial). */
export function periodLabel(p: Period, now: Date = new Date()): string {
  switch (p.kind) {
    case "thisMonth": {
      const m = currentMonthKey(now);
      return `${MONTH_NAMES[m.month - 1]} ${m.year}`;
    }
    case "lastMonth": {
      const m = previousMonth(currentMonthKey(now));
      return `${MONTH_NAMES[m.month - 1]} ${m.year}`;
    }
    case "month":
      return `${MONTH_NAMES[p.month - 1]} ${p.year}`;
    case "last7":
      return "Last 7 days";
    case "last30":
      return "Last 30 days";
    case "last90":
      return "Last 90 days";
    case "thisYear":
      return String(currentMonthKey(now).year);
    case "year":
      return String(p.year);
    case "all":
      return "All time";
    case "custom": {
      const a = parseYmd(p.from);
      const b = parseYmd(p.to);
      if (a.y !== b.y) {
        return `${a.d} ${MONTH_SHORT[a.m - 1]} ${a.y} – ${b.d} ${MONTH_SHORT[b.m - 1]} ${b.y}`;
      }
      if (a.m !== b.m) {
        return `${a.d} ${MONTH_SHORT[a.m - 1]} – ${b.d} ${MONTH_SHORT[b.m - 1]}`;
      }
      return `${a.d} – ${b.d} ${MONTH_SHORT[b.m - 1]}`;
    }
  }
}

/** Distinct Dhaka-local months present in `spentAts`, newest first. */
export function monthsWithData(spentAts: string[]): MonthKey[] {
  const seen = new Set<number>();
  for (const iso of spentAts) {
    const t = Date.parse(iso);
    if (Number.isNaN(t)) continue;
    const d = new Date(t + DHAKA_OFFSET_MS);
    seen.add(d.getUTCFullYear() * 12 + d.getUTCMonth());
  }
  return [...seen]
    .sort((a, b) => b - a)
    .map((k) => ({ year: Math.floor(k / 12), month: (k % 12) + 1 }));
}
