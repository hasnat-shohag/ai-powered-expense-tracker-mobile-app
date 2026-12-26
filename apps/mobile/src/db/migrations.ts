/**
 * Ordered, forward-only schema migrations for the local SQLite mirror.
 *
 * Each entry's index + 1 is its schema version; the runner applies every
 * migration whose version is greater than the database's current
 * `user_version`, inside a transaction, then bumps `user_version`. Migrations
 * are append-only: never edit or reorder a shipped entry, only add new ones.
 */
export const migrations: string[] = [
  // v1 — local core: expenses mirror + the two local-only queues + kv meta.
  `
  CREATE TABLE IF NOT EXISTS expenses (
    id             TEXT PRIMARY KEY NOT NULL,
    group_id       TEXT NOT NULL,
    amount         REAL NOT NULL,
    currency       TEXT NOT NULL DEFAULT 'BDT',
    category       TEXT NOT NULL,
    merchant       TEXT NOT NULL DEFAULT '',
    description    TEXT NOT NULL DEFAULT '',
    payment_method TEXT,
    source         TEXT NOT NULL,
    raw_input      TEXT NOT NULL DEFAULT '',
    receipt_key    TEXT,
    spent_at       TEXT NOT NULL,
    created_at     TEXT NOT NULL,
    updated_at     TEXT NOT NULL,
    deleted_at     TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_expenses_spent_at ON expenses (spent_at);
  CREATE INDEX IF NOT EXISTS idx_expenses_updated_at ON expenses (updated_at);
  CREATE INDEX IF NOT EXISTS idx_expenses_group ON expenses (group_id);

  CREATE TABLE IF NOT EXISTS pending_captures (
    id         TEXT PRIMARY KEY NOT NULL,
    source     TEXT NOT NULL,
    raw_text   TEXT NOT NULL DEFAULT '',
    image_path TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS outbox (
    id         TEXT PRIMARY KEY NOT NULL,
    op         TEXT NOT NULL,
    expense_id TEXT NOT NULL,
    payload    TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_outbox_created_at ON outbox (created_at);

  CREATE TABLE IF NOT EXISTS app_meta (
    key   TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  `,
  // v2 — merchant + description collapse into one optional `note`. Backfill
  // joins the non-empty parts with " · " and caps at 280 chars (the shared
  // schema's max) so no legacy row is ever rejected after the change. Queued
  // outbox payloads (the expense JSON) get the same note and lose the legacy
  // keys, so an offline capture made before the upgrade cannot push note "".
  `
  ALTER TABLE expenses ADD COLUMN note TEXT NOT NULL DEFAULT '';
  UPDATE expenses SET note = substr(
    trim(
      CASE
        WHEN trim(merchant) <> '' AND trim(description) <> '' THEN trim(merchant) || ' · ' || trim(description)
        WHEN trim(merchant) <> '' THEN trim(merchant)
        ELSE trim(description)
      END
    ), 1, 280)
  WHERE note = '';
  UPDATE outbox SET payload = json_set(
    json_remove(payload, '$.merchant', '$.description'),
    '$.note',
    COALESCE((SELECT note FROM expenses WHERE expenses.id = outbox.expense_id), '')
  );
  ALTER TABLE expenses DROP COLUMN merchant;
  ALTER TABLE expenses DROP COLUMN description;
  `,
  // v3 — messages read from bank and wallet SMS (and shared into the app).
  // Only money messages that passed the phone-side filter are ever stored,
  // with balances and long numbers masked. `dedupe_key` makes re-reading the
  // inbox idempotent. `label` keeps the user's verdict from review (expense or
  // not), the training data for a later on-device classifier.
  `
  CREATE TABLE IF NOT EXISTS sms_inbox (
    id          TEXT PRIMARY KEY NOT NULL,
    dedupe_key  TEXT NOT NULL UNIQUE,
    sender      TEXT NOT NULL,
    body        TEXT NOT NULL,
    received_at TEXT NOT NULL,
    kind        TEXT NOT NULL,
    status      TEXT NOT NULL,
    parsed      TEXT,
    label       TEXT,
    expense_id  TEXT,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sms_inbox_status ON sms_inbox (status, received_at);
  `,
];

/** The schema version this build expects — the count of migrations. */
export const TARGET_VERSION = migrations.length;
