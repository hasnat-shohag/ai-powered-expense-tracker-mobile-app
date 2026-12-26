/** SQLite access for `sms_inbox` (see db/migrations.ts v3). */
import { getDb } from "../db/database";
import { newId, nowIso } from "../db/ids";
import type { SmsParsed, SmsRecord } from "./smsModel";

export interface PendingSms {
  id: string;
  sender: string;
  body: string;
  receivedAt: string;
  parsed: SmsParsed;
}

/** Store a message unless one with the same dedupe key is already there. True when stored. */
export async function insertSmsIfNew(rec: SmsRecord): Promise<boolean> {
  const db = await getDb();
  const now = nowIso();
  const res = await db.runAsync(
    `INSERT OR IGNORE INTO sms_inbox
       (id, dedupe_key, sender, body, received_at, kind, status, parsed, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId(),
      rec.dedupeKey,
      rec.sender,
      rec.body,
      rec.receivedAt,
      rec.kind,
      rec.status,
      rec.parsed ? JSON.stringify(rec.parsed) : null,
      now,
      now,
    ],
  );
  return res.changes > 0;
}

/** Expenses read from messages and waiting for review, oldest first. */
export async function listPendingSms(): Promise<PendingSms[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string; sender: string; body: string; received_at: string; parsed: string }>(
    "SELECT id, sender, body, received_at, parsed FROM sms_inbox WHERE status = 'pending' AND parsed IS NOT NULL ORDER BY received_at ASC",
  );
  const out: PendingSms[] = [];
  for (const r of rows) {
    try {
      out.push({ id: r.id, sender: r.sender, body: r.body, receivedAt: r.received_at, parsed: JSON.parse(r.parsed) });
    } catch {
      // A row with unreadable JSON stays out of review rather than breaking it.
    }
  }
  return out;
}

export async function pendingSmsCount(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM sms_inbox WHERE status = 'pending'");
  return row?.n ?? 0;
}

/** Record the review: confirmed rows link to their expense, removed rows are labelled not an expense. */
export async function markSmsReviewed(
  confirmed: { smsId: string; expenseId: string }[],
  rejected: string[],
): Promise<void> {
  if (confirmed.length === 0 && rejected.length === 0) return;
  const db = await getDb();
  const now = nowIso();
  await db.withTransactionAsync(async () => {
    for (const c of confirmed) {
      await db.runAsync(
        "UPDATE sms_inbox SET status = 'confirmed', label = 'expense', expense_id = ?, updated_at = ? WHERE id = ?",
        [c.expenseId, now, c.smsId],
      );
    }
    for (const id of rejected) {
      await db.runAsync(
        "UPDATE sms_inbox SET status = 'rejected', label = 'not_expense', updated_at = ? WHERE id = ?",
        [now, id],
      );
    }
  });
}

/** The category last used for an expense with this note, so a repeat merchant is pre-filled. */
export async function lastCategoryForNote(note: string): Promise<string> {
  if (!note.trim()) return "";
  const db = await getDb();
  const row = await db.getFirstAsync<{ category: string }>(
    "SELECT category FROM expenses WHERE note = ? AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1",
    [note],
  );
  return row?.category ?? "";
}
