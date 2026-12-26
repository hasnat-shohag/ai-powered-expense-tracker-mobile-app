import { describe, expect, it } from "vitest";
import { migrations, TARGET_VERSION } from "./migrations";

/** Minimal slice of node:sqlite's DatabaseSync used here (the app tsconfig has no Node types). */
interface SqliteDb {
  exec(sql: string): void;
  prepare(sql: string): { run(...p: unknown[]): unknown; all(...p: unknown[]): Record<string, unknown>[] };
  close(): void;
}
const sqliteModule = "node:sqlite";
const { DatabaseSync } = (await import(/* @vite-ignore */ sqliteModule)) as {
  DatabaseSync: new (path: string) => SqliteDb;
};

describe("sqlite migrations", () => {
  it("targets version 3", () => {
    expect(TARGET_VERSION).toBe(3);
  });

  it("v3 creates sms_inbox with a unique dedupe key", () => {
    const db = new DatabaseSync(":memory:");
    for (const m of migrations) db.exec(m);
    const insert = (id: string) =>
      db
        .prepare(
          "INSERT INTO sms_inbox (id, dedupe_key, sender, body, received_at, kind, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .run(id, "bkash:ab12", "bKash", "Payment Tk 300", "2026-12-26T00:00:00.000Z", "expense", "pending", "t", "t");
    insert("a");
    expect(() => insert("b")).toThrow();
    db.close();
  });

  it("v2 adds note, backfills it and drops merchant/description", () => {
    const v2 = migrations[1];
    expect(v2).toContain("ADD COLUMN note");
    expect(v2).toContain("DROP COLUMN merchant");
    expect(v2).toContain("DROP COLUMN description");
    expect(v2).toContain("substr(");
  });
});

describe("v1 → v2 on real SQLite", () => {
  const legacyExpense = (id: string, merchant: string, description: string) => ({
    id,
    groupId: "g1",
    amount: 120,
    currency: "BDT",
    category: "Food",
    merchant,
    description,
    paymentMethod: null,
    source: "text",
    rawInput: "lunch",
    receiptKey: null,
    spentAt: "2026-12-01T06:00:00.000Z",
    createdAt: "2026-12-01T06:00:00.000Z",
    updatedAt: "2026-12-01T06:00:00.000Z",
    deletedAt: null,
  });

  function upgradedDb(): SqliteDb {
    const db = new DatabaseSync(":memory:");
    db.exec(migrations[0]!);
    const insertExpense = db.prepare(
      `INSERT INTO expenses (id, group_id, amount, currency, category, merchant, description,
         payment_method, source, raw_input, receipt_key, spent_at, created_at, updated_at, deleted_at)
       VALUES (?, 'g1', 120, 'BDT', 'Food', ?, ?, NULL, 'text', 'lunch', NULL, ?, ?, ?, NULL)`,
    );
    const ts = "2026-12-01T06:00:00.000Z";
    insertExpense.run("e1", "Star Kabab", "Lunch with team", ts, ts, ts);
    insertExpense.run("e2", "", "", ts, ts, ts);
    const insertOutbox = db.prepare(
      "INSERT INTO outbox (id, op, expense_id, payload, created_at) VALUES (?, ?, ?, ?, ?)",
    );
    insertOutbox.run("o1", "upsert", "e1", JSON.stringify(legacyExpense("e1", "Star Kabab", "Lunch with team")), ts);
    insertOutbox.run("o2", "upsert", "e2", JSON.stringify(legacyExpense("e2", "", "")), ts);
    // An op whose expense row is gone locally still gets a note key.
    insertOutbox.run("o3", "delete", "e9", JSON.stringify(legacyExpense("e9", "Old", "")), ts);
    db.exec(migrations[1]!);
    return db;
  }

  it("backfills expenses.note and drops the legacy columns", () => {
    const db = upgradedDb();
    const rows = db.prepare("SELECT id, note FROM expenses ORDER BY id").all();
    expect(rows.map((r) => ({ ...r }))).toEqual([
      { id: "e1", note: "Star Kabab · Lunch with team" },
      { id: "e2", note: "" },
    ]);
    const cols = db.prepare("PRAGMA table_info(expenses)").all().map((c) => c.name);
    expect(cols).toContain("note");
    expect(cols).not.toContain("merchant");
    expect(cols).not.toContain("description");
    db.close();
  });

  it("rewrites queued outbox payloads: note set, merchant/description removed", () => {
    const db = upgradedDb();
    const payloads = Object.fromEntries(
      db
        .prepare("SELECT id, payload FROM outbox ORDER BY id")
        .all()
        .map((r) => [r.id as string, JSON.parse(r.payload as string) as Record<string, unknown>]),
    );
    expect(payloads.o1).toMatchObject({ id: "e1", note: "Star Kabab · Lunch with team", amount: 120 });
    expect(payloads.o2).toMatchObject({ id: "e2", note: "" });
    expect(payloads.o3).toMatchObject({ id: "e9", note: "" });
    for (const p of Object.values(payloads)) {
      expect(p).not.toHaveProperty("merchant");
      expect(p).not.toHaveProperty("description");
    }
    db.close();
  });
});
