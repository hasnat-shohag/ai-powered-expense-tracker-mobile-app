import { EXPENSE_COLUMNS } from "./mappers";

/**
 * Pure, framework-free query helpers for the local ledger — Dhaka month math
 * and the History search SQL builder. Kept free of any `expo-sqlite` import so
 * it loads (and is unit-testable) under Node.
 */

import { monthRangeUtc } from "../filters/period";
import type { MonthKey } from "../filters/period";

// Dhaka month math lives in the shared period engine; re-exported so existing
// imports from this module keep working.
export {
  DHAKA_OFFSET_MS,
  currentMonthKey,
  monthRangeUtc,
  previousMonth,
} from "../filters/period";
export type { MonthKey } from "../filters/period";

/** Filters for the History screen's search + filter bar. */
export interface ExpenseFilters {
  month?: MonthKey;
  from?: string;
  to?: string;
  category?: string;
  /** A payment method, or the literal "unknown" to match NULL. */
  paymentMethod?: string;
  search?: string;
}

/**
 * Pure builder: turn History filters into a parameterized SELECT over active
 * rows, newest first, keyset-paginated by `spent_at`. Extracted so it is
 * unit-testable without a SQLite runtime.
 */
export function buildSearchSql(
  filters: ExpenseFilters,
  limit: number,
  cursorSpentAt?: string,
): { sql: string; args: (string | number)[] } {
  const where: string[] = ["deleted_at IS NULL"];
  const args: (string | number)[] = [];

  if (filters.month) {
    const { start, end } = monthRangeUtc(filters.month);
    where.push("spent_at >= ? AND spent_at < ?");
    args.push(start, end);
  } else {
    if (filters.from) {
      where.push("spent_at >= ?");
      args.push(filters.from);
    }
    if (filters.to) {
      where.push("spent_at < ?");
      args.push(filters.to);
    }
  }
  if (filters.category) {
    where.push("category = ?");
    args.push(filters.category);
  }
  if (filters.paymentMethod) {
    if (filters.paymentMethod === "unknown") {
      where.push("payment_method IS NULL");
    } else {
      where.push("payment_method = ?");
      args.push(filters.paymentMethod);
    }
  }
  if (filters.search) {
    const needle = `%${filters.search}%`;
    where.push(
      "(note LIKE ? OR category LIKE ? OR raw_input LIKE ?)",
    );
    args.push(needle, needle, needle);
  }
  if (cursorSpentAt) {
    where.push("spent_at < ?");
    args.push(cursorSpentAt);
  }

  const sql =
    `SELECT ${EXPENSE_COLUMNS} FROM expenses WHERE ${where.join(" AND ")} ` +
    `ORDER BY spent_at DESC, id DESC LIMIT ?`;
  args.push(limit);
  return { sql, args };
}
