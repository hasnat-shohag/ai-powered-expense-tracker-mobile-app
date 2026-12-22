import { and, eq, sql } from "drizzle-orm";
import { db as dbSchema } from "@expense/shared";
import { getDb } from "./db.js";

const { users } = dbSchema;

/**
 * Ask daily rate limit, stored on `users.usage` as `{ askDay, askCount }`.
 * The day is the Asia/Dhaka calendar day (fixed +06:00, no DST).
 *
 * `nextAskUsage` is the pure rule (tested in isolation; the handler uses it as
 * a fast pre-check). `claimAskSlot` enforces the same rule atomically in one
 * UPDATE that only matches while the user is under the limit, so concurrent
 * requests can never push the count past it.
 */
export const ASK_DAILY_LIMIT = 30;

export interface AskUsage {
  askDay: string;
  askCount: number;
  [key: string]: unknown;
}

const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

/** YYYY-MM-DD in Asia/Dhaka for the given instant. */
export function dhakaDay(nowMs: number = Date.now()): string {
  return new Date(nowMs + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}

/** A stored count that is not a non-negative integer counts as 0 (matches the SQL). */
function storedCount(v: unknown): number {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

export function nextAskUsage(
  usage: unknown,
  day: string,
  limit: number,
): { allowed: boolean; usage: AskUsage } {
  const prev =
    typeof usage === "object" && usage !== null && !Array.isArray(usage)
      ? (usage as Record<string, unknown>)
      : {};
  if (prev.askDay !== day) {
    return { allowed: true, usage: { ...prev, askDay: day, askCount: 1 } };
  }
  const count = storedCount(prev.askCount);
  if (count >= limit) {
    return { allowed: false, usage: { ...prev, askDay: day, askCount: count } };
  }
  return { allowed: true, usage: { ...prev, askDay: day, askCount: count + 1 } };
}

/** The guarded increment as an unexecuted builder (for .toSQL() assertions). */
export function claimAskSlotQuery(ownerId: string, day: string, limit: number) {
  const count = sql`(CASE WHEN ${users.usage}->>'askCount' ~ '^[0-9]+$' THEN (${users.usage}->>'askCount')::int ELSE 0 END)`;
  const newDay = sql`${users.usage}->>'askDay' IS DISTINCT FROM ${day}::text`;
  return getDb()
    .update(users)
    .set({
      usage: sql`CASE WHEN ${newDay}
        THEN ${users.usage} || jsonb_build_object('askDay', ${day}::text, 'askCount', 1)
        ELSE ${users.usage} || jsonb_build_object('askCount', ${count} + 1) END`,
    })
    .where(and(eq(users.id, ownerId), sql`(${newDay} OR ${count} < ${limit}::int)`))
    .returning({ usage: users.usage });
}

/**
 * Count one Ask request for today. Returns the new usage, or null when the
 * user is already at the limit (or the row is missing).
 */
export async function claimAskSlot(
  ownerId: string,
  day: string = dhakaDay(),
  limit: number = ASK_DAILY_LIMIT,
): Promise<AskUsage | null> {
  const rows = await claimAskSlotQuery(ownerId, day, limit);
  return (rows[0]?.usage as AskUsage | undefined) ?? null;
}
