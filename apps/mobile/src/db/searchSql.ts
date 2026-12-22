import { EXPENSE_COLUMNS } from "./mappers";

/**
 * Pure, framework-free query helpers for the local ledger — Dhaka month math
 * and the filter-to-SQL builders. Kept free of any `expo-sqlite` import so
 * it loads (and is unit-testable) under Node.
 */

import { resolvePeriod } from "../filters/period";
import type { FilterState } from "../filters/filters";

// Dhaka month math lives in the shared period engine; re-exported so existing
// imports from this module keep working.
export {
  DHAKA_OFFSET_MS,
  currentMonthKey,
  monthRangeUtc,
  previousMonth,
} from "../filters/period";
export type { MonthKey } from "../filters/period";

type Arg = string | number;

/** Keyset cursor: the last row of the previous page. */
export interface SearchCursor {
  spentAt: string;
  amount: number;
  id: string;
}

function placeholders(n: number): string {
  return Array(n).fill("?").join(",");
}

/** WHERE clauses + bound args shared by the list and summary queries. */
function buildWhere(f: FilterState): { where: string[]; args: Arg[] } {
  const where: string[] = ["deleted_at IS NULL"];
  const args: Arg[] = [];

  const { from, to } = resolvePeriod(f.period);
  if (from) {
    where.push("spent_at >= ?");
    args.push(from);
  }
  if (to) {
    where.push("spent_at < ?");
    args.push(to);
  }
  if (f.categories.length > 0) {
    where.push(`category IN (${placeholders(f.categories.length)})`);
    args.push(...f.categories);
  }
  if (f.paymentMethods.length > 0) {
    const named = f.paymentMethods.filter((p) => p !== "unknown");
    const unknown = named.length !== f.paymentMethods.length;
    const inList = `payment_method IN (${placeholders(named.length)})`;
    if (unknown && named.length > 0) {
      where.push(`(payment_method IS NULL OR ${inList})`);
    } else if (unknown) {
      where.push("payment_method IS NULL");
    } else {
      where.push(inList);
    }
    args.push(...named);
  }
  if (f.sources.length > 0) {
    where.push(`source IN (${placeholders(f.sources.length)})`);
    args.push(...f.sources);
  }
  if (f.minAmount !== undefined) {
    where.push("amount >= ?");
    args.push(f.minAmount);
  }
  if (f.maxAmount !== undefined) {
    where.push("amount <= ?");
    args.push(f.maxAmount);
  }
  const term = f.search.trim();
  if (term) {
    const needle = `%${term}%`;
    where.push("(note LIKE ? OR category LIKE ?)");
    args.push(needle, needle);
  }
  return { where, args };
}

const SORTS = {
  newest: { col: "spent_at", dir: "DESC", cmp: "<" },
  oldest: { col: "spent_at", dir: "ASC", cmp: ">" },
  highest: { col: "amount", dir: "DESC", cmp: "<" },
  lowest: { col: "amount", dir: "ASC", cmp: ">" },
} as const;

/**
 * Pure builder: turn a FilterState into a parameterized, keyset-paginated
 * SELECT over active rows. The cursor condition matches the sort key, with
 * `id` as the tiebreaker.
 */
export function buildSearchSql(
  f: FilterState,
  limit: number,
  cursor?: SearchCursor,
): { sql: string; args: Arg[] } {
  const { where, args } = buildWhere(f);
  const { col, dir, cmp } = SORTS[f.sort];
  if (cursor) {
    where.push(`(${col} ${cmp} ? OR (${col} = ? AND id ${cmp} ?))`);
    const key = col === "amount" ? cursor.amount : cursor.spentAt;
    args.push(key, key, cursor.id);
  }
  const sql =
    `SELECT ${EXPENSE_COLUMNS} FROM expenses WHERE ${where.join(" AND ")} ` +
    `ORDER BY ${col} ${dir}, id ${dir} LIMIT ?`;
  args.push(limit);
  return { sql, args };
}

/**
 * Pure builder for the summary queries. Applies every filter except sort and
 * pagination; all four statements share the same bound `args`.
 */
export function buildSummarySql(f: FilterState): {
  totalsSql: string;
  byCategorySql: string;
  byPaymentMethodSql: string;
  dailySql: string;
  args: Arg[];
} {
  const { where, args } = buildWhere(f);
  const W = where.join(" AND ");
  return {
    totalsSql: `SELECT SUM(amount) AS total, COUNT(*) AS count, MAX(currency) AS currency FROM expenses WHERE ${W}`,
    byCategorySql: `SELECT category AS key, SUM(amount) AS total, COUNT(*) AS count FROM expenses WHERE ${W} GROUP BY category ORDER BY total DESC`,
    byPaymentMethodSql: `SELECT COALESCE(payment_method, 'unknown') AS key, SUM(amount) AS total, COUNT(*) AS count FROM expenses WHERE ${W} GROUP BY key ORDER BY total DESC`,
    dailySql: `SELECT date(spent_at, '+6 hours') AS day, SUM(amount) AS total, COUNT(*) AS count FROM expenses WHERE ${W} GROUP BY day ORDER BY day`,
    args,
  };
}
