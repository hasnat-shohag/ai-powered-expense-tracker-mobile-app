-- Safe to re-run: every statement is idempotent.

-- Note field: merchant + description merge into one optional note.
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS note text NOT NULL DEFAULT '';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_name = 'expenses' AND column_name = 'merchant')
     AND EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_name = 'expenses' AND column_name = 'description') THEN
    EXECUTE $q$UPDATE expenses SET note = left(trim(concat_ws(' · ', nullif(merchant,''), nullif(description,''))), 280) WHERE note = ''$q$;
  END IF;
END $$;
-- expenseSchema.note is max(280); cap rows from an earlier uncapped run.
UPDATE expenses SET note = left(note, 280) WHERE length(note) > 280;
ALTER TABLE expenses DROP COLUMN IF EXISTS merchant, DROP COLUMN IF EXISTS description;

-- Task 5.1: admin settings store + encrypted provider keys.
CREATE TABLE IF NOT EXISTS app_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

CREATE TABLE IF NOT EXISTS provider_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL DEFAULT '',
  base_url text NOT NULL,
  encrypted_key text NOT NULL,
  last4 text NOT NULL,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Task 6.1: per-user usage counters (Ask daily rate limit).
ALTER TABLE users ADD COLUMN IF NOT EXISTS usage jsonb NOT NULL DEFAULT '{}'::jsonb;
