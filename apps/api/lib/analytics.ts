import { and, desc, ilike, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db as dbSchema, type Expense } from "@expense/shared";
import { getDb } from "./db.js";
import { expenseConditions, rowToExpense } from "./expenseQuery.js";

const { expenses } = dbSchema;

/**
 * Fixed, owner-scoped analytics queries behind the Ask chat's tools. The model
 * never writes SQL: it only picks one of these functions and supplies
 * zod-validated arguments. Every query
 *   - filters `owner_id = $ownerId` and `deleted_at IS NULL` (via the shared
 *     `expenseConditions`), and
 *   - is clamped to the request range: tool-supplied `from`/`to` can narrow
 *     the window, never widen it (`clampRange`). The one exception is
 *     `comparePeriods`, which may also look back one range-length window
 *     before `range.from` (`compareRange`) so "this month vs last month"
 *     works on the default range.
 * A window that ends up empty returns zero totals / empty lists, not errors.
 */

export interface TimeRange {
  from: Date;
  to: Date;
}

export const MAX_TOOL_ROWS = 10;
export const MAX_BARS = 12;
export const DEFAULT_TZ = "Asia/Dhaka";

const iso = z.string().datetime({ offset: true });
const windowArgs = { from: iso.optional(), to: iso.optional() };
/** Any requested limit is clamped to 1..10 (default 5) rather than rejected. */
const limit = z.coerce
  .number()
  .int()
  .optional()
  .transform((n) => Math.min(Math.max(n ?? 5, 1), MAX_TOOL_ROWS));

export const totalSpendArgs = z.object({ ...windowArgs, category: z.string().trim().min(1).max(80).optional() });
export const breakdownArgs = z.object({
  ...windowArgs,
  by: z.enum(["category", "paymentMethod", "day", "week", "month"]),
});
export const topExpensesArgs = z.object({ ...windowArgs, limit, category: z.string().trim().min(1).max(80).optional() });
export const searchExpensesArgs = z.object({ ...windowArgs, query: z.string().trim().min(1).max(100), limit });
export const comparePeriodsArgs = z.object({ aFrom: iso, aTo: iso, bFrom: iso, bTo: iso });

export type TotalSpendArgs = z.input<typeof totalSpendArgs>;
export type BreakdownArgs = z.input<typeof breakdownArgs>;
export type TopExpensesArgs = z.input<typeof topExpensesArgs>;
export type SearchExpensesArgs = z.input<typeof searchExpensesArgs>;
export type ComparePeriodsArgs = z.input<typeof comparePeriodsArgs>;

/**
 * Narrow `args` to the request `range`. Missing ends default to the range; a
 * window entirely outside it collapses to an empty range (from === to).
 */
export function clampRange(
  args: { from?: string | Date; to?: string | Date },
  range: TimeRange,
): TimeRange {
  const ms = (v: string | Date | undefined, fallback: Date) => {
    const t = v === undefined ? NaN : new Date(v).getTime();
    return Number.isFinite(t) ? t : fallback.getTime();
  };
  const from = Math.max(ms(args.from, range.from), range.from.getTime());
  const to = Math.min(ms(args.to, range.to), range.to.getTime());
  return { from: new Date(Math.min(from, to)), to: new Date(to) };
}

const isEmpty = (r: TimeRange) => r.from.getTime() >= r.to.getTime();

/**
 * Signals for the model when the range changed the requested window:
 * `clamped` = narrowed, `outsideRange` = nothing of it is inside the range.
 * Only present when true, so "no spending" stays distinguishable from
 * "you asked about a period outside the selected range".
 */
export interface ClampFlags {
  clamped?: true;
  outsideRange?: true;
}

export function clampFlags(
  args: { from?: string | Date; to?: string | Date },
  range: TimeRange,
): ClampFlags {
  const r = clampRange(args, range);
  const narrowed =
    (args.from !== undefined && new Date(args.from).getTime() < range.from.getTime()) ||
    (args.to !== undefined && new Date(args.to).getTime() > range.to.getTime());
  return {
    ...(narrowed || isEmpty(r) ? { clamped: true as const } : {}),
    ...(isEmpty(r) ? { outsideRange: true as const } : {}),
  };
}

/** Escape LIKE/ILIKE wildcards so user text matches literally (backslash is PG's default escape). */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Owner + tombstone + clamped-range conditions. The category match is
 * case-insensitive here (the model may say "food" for "Food"), unlike the
 * exact filter of /api/expenses, which is left unchanged.
 */
function scoped(ownerId: string, r: TimeRange, category?: string): SQL[] {
  const conds = expenseConditions(
    ownerId,
    { from: r.from.toISOString(), to: r.to.toISOString(), limit: 1 },
    DEFAULT_TZ, // unused without `month`
  );
  if (category) conds.push(sql`lower(${expenses.category}) = lower(${category})`);
  return conds;
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};

// ---- Query builders (unexecuted, so tests can assert on .toSQL()) ----------

export function totalSpendQuery(ownerId: string, range: TimeRange, args: TotalSpendArgs) {
  const r = clampRange(args, range);
  return getDb()
    .select({
      total: sql<string | null>`coalesce(sum(${expenses.amount}), 0)`,
      count: sql<number>`count(*)::int`,
    })
    .from(expenses)
    .where(and(...scoped(ownerId, r, args.category)));
}

const TRUNC = { day: "day", week: "week", month: "month" } as const;

/** Bucket caps: time keys keep the most recent N buckets, in date order. */
export const BUCKET_CAP = { category: MAX_BARS, paymentMethod: MAX_BARS, day: 31, week: 26, month: 24 } as const;
const isTimeKey = (by: BreakdownArgs["by"]) => by === "day" || by === "week" || by === "month";

export function breakdownQuery(
  ownerId: string,
  range: TimeRange,
  args: BreakdownArgs,
  tz: string = DEFAULT_TZ,
) {
  const r = clampRange(args, range);
  let key: SQL<string>;
  if (args.by === "category") {
    key = sql<string>`${expenses.category}`;
  } else if (args.by === "paymentMethod") {
    key = sql<string>`coalesce(${expenses.paymentMethod}, 'unknown')`;
  } else {
    // Unit comes from a fixed whitelist; tz is a bind param. Buckets are local.
    const unit = sql.raw(`'${TRUNC[args.by]}'`);
    const fmt = sql.raw(args.by === "month" ? "'YYYY-MM'" : "'YYYY-MM-DD'");
    key = sql<string>`to_char(date_trunc(${unit}, ${expenses.spentAt} AT TIME ZONE ${tz}), ${fmt})`;
  }
  return (
    getDb()
      .select({ key, total: sql<string>`coalesce(sum(${expenses.amount}), 0)` })
      .from(expenses)
      .where(and(...scoped(ownerId, r)))
      // Ordinals: a repeated tz bind param would not match the SELECT expression.
      .groupBy(sql`1`)
      // Time keys: newest buckets first (reversed to date order after fetch).
      // Others: largest first. One extra row detects truncation.
      .orderBy(isTimeKey(args.by) ? desc(sql`1`) : desc(sql`sum(${expenses.amount})`))
      .limit(BUCKET_CAP[args.by] + 1)
  );
}

export function topExpensesQuery(ownerId: string, range: TimeRange, args: TopExpensesArgs) {
  const r = clampRange(args, range);
  return getDb()
    .select()
    .from(expenses)
    .where(and(...scoped(ownerId, r, args.category)))
    .orderBy(desc(expenses.amount), desc(expenses.spentAt))
    .limit(limit.parse(args.limit));
}

export function searchExpensesQuery(ownerId: string, range: TimeRange, args: SearchExpensesArgs) {
  const r = clampRange(args, range);
  const needle = `%${escapeLike(args.query.trim())}%`;
  const match = or(ilike(expenses.note, needle), ilike(expenses.category, needle))!;
  return getDb()
    .select()
    .from(expenses)
    .where(and(...scoped(ownerId, r), match))
    .orderBy(desc(expenses.spentAt))
    .limit(limit.parse(args.limit));
}

// ---- Tools ----------------------------------------------------------------

export async function totalSpend(
  ownerId: string,
  range: TimeRange,
  args: TotalSpendArgs,
): Promise<{ total: number; count: number } & ClampFlags> {
  const flags = clampFlags(args, range);
  if (isEmpty(clampRange(args, range))) return { total: 0, count: 0, ...flags };
  const rows = await totalSpendQuery(ownerId, range, args);
  return { total: num(rows[0]?.total), count: num(rows[0]?.count), ...flags };
}

export async function breakdown(
  ownerId: string,
  range: TimeRange,
  args: BreakdownArgs,
  tz: string = DEFAULT_TZ,
): Promise<{ items: { key: string; total: number }[]; truncated: boolean } & ClampFlags> {
  const flags = clampFlags(args, range);
  if (isEmpty(clampRange(args, range))) return { items: [], truncated: false, ...flags };
  const cap = BUCKET_CAP[args.by];
  const rows = (await breakdownQuery(ownerId, range, args, tz)).map((r) => ({
    key: String(r.key ?? "unknown"),
    total: num(r.total),
  }));
  const truncated = rows.length > cap;
  const items = isTimeKey(args.by)
    ? // Most recent `cap` buckets, then chronological (keys sort as dates).
      rows
        .sort((x, y) => (x.key < y.key ? 1 : x.key > y.key ? -1 : 0))
        .slice(0, cap)
        .reverse()
    : rows.sort((x, y) => y.total - x.total).slice(0, cap);
  return { items, truncated, ...flags };
}

export async function topExpenses(
  ownerId: string,
  range: TimeRange,
  args: TopExpensesArgs,
): Promise<{ items: Expense[] } & ClampFlags> {
  const flags = clampFlags(args, range);
  if (isEmpty(clampRange(args, range))) return { items: [], ...flags };
  const rows = await topExpensesQuery(ownerId, range, args);
  return { items: rows.slice(0, MAX_TOOL_ROWS).map(rowToExpense), ...flags };
}

export async function searchExpenses(
  ownerId: string,
  range: TimeRange,
  args: SearchExpensesArgs,
): Promise<{ items: Expense[] } & ClampFlags> {
  const flags = clampFlags(args, range);
  if (isEmpty(clampRange(args, range))) return { items: [], ...flags };
  const rows = await searchExpensesQuery(ownerId, range, args);
  return { items: rows.slice(0, MAX_TOOL_ROWS).map(rowToExpense), ...flags };
}

export interface PeriodTotal extends ClampFlags {
  from: string;
  to: string;
  total: number;
  count: number;
}

/**
 * The window `comparePeriods` may read: the request range extended back by
 * one range length but at least 31 days, i.e. [from - max(to - from, 31d), to),
 * so "last month" is whole even after a short selected month (Feb, Nov).
 * Still bounded, so a baseline older than that stays `outsideRange`.
 */
const MIN_LOOKBACK_MS = 31 * 24 * 60 * 60 * 1000;

export function compareRange(range: TimeRange): TimeRange {
  const len = Math.max(range.to.getTime() - range.from.getTime(), MIN_LOOKBACK_MS);
  return { from: new Date(range.from.getTime() - len), to: range.to };
}

/**
 * Totals for period A and baseline B (each clamped to `compareRange(range)`, with
 * `clamped`/`outsideRange` flags) and A's change vs B in percent (one
 * decimal); null when B is zero.
 */
export async function comparePeriods(
  ownerId: string,
  range: TimeRange,
  args: ComparePeriodsArgs,
): Promise<{ a: PeriodTotal; b: PeriodTotal; deltaPct: number | null }> {
  const window = compareRange(range);
  const period = async (from: string, to: string): Promise<PeriodTotal> => {
    const r = clampRange({ from, to }, window);
    const t = await totalSpend(ownerId, r, {});
    return { from: r.from.toISOString(), to: r.to.toISOString(), ...t, ...clampFlags({ from, to }, window) };
  };
  const a = await period(args.aFrom, args.aTo);
  const b = await period(args.bFrom, args.bTo);
  const deltaPct = b.total === 0 ? null : Math.round(((a.total - b.total) / b.total) * 1000) / 10;
  return { a, b, deltaPct };
}
