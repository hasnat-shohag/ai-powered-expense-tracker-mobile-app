import type { VercelRequest, VercelResponse } from "@vercel/node";
import { and, eq, gt, sql } from "drizzle-orm";
import {
  LEGACY_SOURCES,
  syncRequestSchema,
  expenseSchema,
  type Expense,
  type SyncResponse,
} from "@expense/shared";
import { db as dbSchema } from "@expense/shared";
import { requireAuth } from "../lib/auth.js";
import { getDb } from "../lib/db.js";

const { expenses } = dbSchema;

/**
 * POST /api/sync — push local outbox ops, then pull remote changes.
 *
 * Conflict policy: last-write-wins by `updated_at` (single user, rare
 * conflicts). Deletes are soft (tombstone via `deleted_at`) and propagate both
 * ways. Neon's HTTP driver is single-statement, so ops are applied one at a
 * time; each write is idempotent and LWW-guarded, so a partial run is safe to
 * retry. Every read and write is scoped to the authenticated owner.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  if (req.method !== "POST") {
    res.status(405).json({ error: "method not allowed" });
    return;
  }

  const parsed = syncRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "bad request", issues: parsed.error.issues });
    return;
  }

  const db = getDb();

  try {
    // ---- Push: apply each op with an updated_at-guarded upsert. ----
    const rawOps = Array.isArray((req.body as { ops?: unknown })?.ops)
      ? ((req.body as { ops: unknown[] }).ops)
      : [];
    for (const [i, op] of parsed.data.ops.entries()) {
      // Zod defaults `note` to "", so ask the raw body whether it was sent.
      const rawExpense = (rawOps[i] as { expense?: object } | undefined)?.expense;
      const noteProvided = !!rawExpense && "note" in rawExpense;
      const { insert, update } = toUpsertValues(op, auth.ownerId, noteProvided);
      await db
        .insert(expenses)
        .values(insert)
        .onConflictDoUpdate({
          target: expenses.id,
          set: update,
          // Last-write-wins, owner-guarded: only the owner may overwrite, and
          // only with a newer row. A guessed foreign `id` is a silent no-op.
          setWhere: and(
            eq(expenses.ownerId, auth.ownerId),
            sql`${expenses.updatedAt} <= ${insert.updatedAt}`,
          ),
        });
    }

    // ---- Pull: this owner's rows changed since the cursor (tombstones incl). ----
    const since = parsed.data.since ? new Date(parsed.data.since) : null;
    const changedRows = await db
      .select()
      .from(expenses)
      .where(
        and(
          eq(expenses.ownerId, auth.ownerId),
          since ? gt(expenses.updatedAt, since) : undefined,
        ),
      );

    // Older APKs reject sources they don't know, which would break their sync.
    const changed = changedRows
      .map(fromRow)
      .map((e) => (parsed.data.extendedSources ? e : toLegacySource(e)));
    const cursor = changed.reduce(
      (max, e) => (e.updatedAt > max ? e.updatedAt : max),
      since ? since.toISOString() : new Date(0).toISOString(),
    );

    const body: SyncResponse = { changed, cursor: new Date(cursor).toISOString() };
    res.status(200).json(body);
  } catch (err) {
    res.status(500).json({ error: "sync failed", detail: String(err) });
  }
}

/**
 * Wire op → insert values + conflict-update set, owner stamped server-side.
 * `noteProvided` says whether the raw client payload carried a `note` key: a
 * legacy client (merchant/description, no note) must not wipe an existing note
 * on update, though a fresh insert still gets `note = ""`.
 */
export function toUpsertValues(
  { op, expense: e }: { op: string; expense: Expense },
  ownerId: string,
  noteProvided: boolean,
) {
  const insert = {
    id: e.id,
    ownerId,
    groupId: e.groupId,
    amount: e.amount.toFixed(2),
    currency: e.currency,
    category: e.category,
    note: e.note ?? "",
    paymentMethod: e.paymentMethod,
    source: e.source,
    rawInput: e.rawInput,
    receiptKey: e.receiptKey,
    spentAt: new Date(e.spentAt),
    createdAt: new Date(e.createdAt),
    updatedAt: new Date(e.updatedAt),
    deletedAt:
      op === "delete"
        ? new Date(e.deletedAt ?? e.updatedAt)
        : e.deletedAt
          ? new Date(e.deletedAt)
          : null,
  };
  const { id: _id, ownerId: _o, createdAt: _c, note, ...rest } = insert;
  const update: Omit<typeof insert, "id" | "ownerId" | "createdAt" | "note"> & {
    note?: string;
  } = rest;
  if (noteProvided) update.note = note;
  return { insert, update };
}

/**
 * For apps that predate the `sms` and `notification` sources: send those rows
 * as `text`. The stored row keeps its real source.
 */
export function toLegacySource(e: Expense): Expense {
  return (LEGACY_SOURCES as readonly string[]).includes(e.source) ? e : { ...e, source: "text" };
}

/** DB row → wire Expense (validated; owner_id is stripped by the schema). */
function fromRow(r: typeof expenses.$inferSelect): Expense {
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
