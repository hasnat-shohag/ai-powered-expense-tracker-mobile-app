import { and, eq, gte, ilike, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import { db as dbSchema, expenseSchema, type Expense } from "@expense/shared";
import type { ExpenseQuery } from "@expense/shared";

const { expenses } = dbSchema;

/**
 * Build the shared WHERE conditions for owner-scoped expense reads (list +
 * summary), from a validated query. The time window is resolved in the user's
 * timezone when `month` is given (via Postgres `AT TIME ZONE`, parameterized so
 * a user-set tz can't inject SQL); otherwise from/to UTC instants are used.
 * `tz` and `month` are passed as bind params.
 */
export function expenseConditions(
  ownerId: string,
  q: ExpenseQuery,
  tz: string,
): SQL[] {
  const conds: SQL[] = [eq(expenses.ownerId, ownerId), isNull(expenses.deletedAt)];

  if (q.month) {
    // Local month boundaries → UTC instants.
    const start = sql`((${q.month} || '-01')::timestamp AT TIME ZONE ${tz})`;
    conds.push(sql`${expenses.spentAt} >= ${start}`);
    conds.push(sql`${expenses.spentAt} < ${start} + interval '1 month'`);
  } else {
    if (q.from) conds.push(gte(expenses.spentAt, new Date(q.from)));
    if (q.to) conds.push(lt(expenses.spentAt, new Date(q.to)));
  }

  if (q.category) conds.push(eq(expenses.category, q.category));
  if (q.paymentMethod) conds.push(eq(expenses.paymentMethod, q.paymentMethod));

  if (q.search) {
    const needle = `%${q.search}%`;
    const match = or(
      ilike(expenses.note, needle),
      ilike(expenses.category, needle),
      ilike(expenses.rawInput, needle),
    );
    if (match) conds.push(match);
  }

  return conds;
}

/** Convenience: fold the conditions into a single ANDed clause. */
export function expenseWhere(ownerId: string, q: ExpenseQuery, tz: string) {
  return and(...expenseConditions(ownerId, q, tz));
}

/** DB row → wire Expense (validated; owner_id is stripped by the schema). */
export function rowToExpense(r: typeof expenses.$inferSelect): Expense {
  return expenseSchema.parse({
    id: r.id,
    groupId: r.groupId,
    amount: Number(r.amount),
    currency: r.currency,
    category: r.category,
    note: r.note,
    paymentMethod: r.paymentMethod,
    source: r.source,
    rawInput: r.rawInput,
    receiptKey: r.receiptKey,
    spentAt: r.spentAt.toISOString(),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    deletedAt: r.deletedAt ? r.deletedAt.toISOString() : null,
  });
}

/** Minimal query-builder surface (a Drizzle db) for the summary's daily series. */
interface SelectDb {
  select: ReturnType<typeof import("drizzle-orm/neon-http").drizzle>["select"];
}

/**
 * Daily series for /api/expenses/summary: one row per local day in `tz`. The
 * tz is bound once; GROUP BY / ORDER BY use the ordinal, since a repeated tz
 * bind param would not match the SELECT expression in Postgres.
 */
export function dailySummaryQuery(db: SelectDb, where: SQL | undefined, tz: string) {
  const dayKey = sql<string>`to_char(${expenses.spentAt} AT TIME ZONE ${tz}, 'YYYY-MM-DD')`;
  return db
    .select({
      day: dayKey,
      total: sql<string>`coalesce(sum(${expenses.amount}), 0)`,
      count: sql<number>`count(*)::int`,
    })
    .from(expenses)
    .where(where)
    .groupBy(sql`1`)
    .orderBy(sql`1`);
}
