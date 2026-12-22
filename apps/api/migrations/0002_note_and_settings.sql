ALTER TABLE expenses ADD COLUMN IF NOT EXISTS note text NOT NULL DEFAULT '';
UPDATE expenses SET note = trim(concat_ws(' · ', nullif(merchant,''), nullif(description,''))) WHERE note = '';
ALTER TABLE expenses DROP COLUMN merchant, DROP COLUMN description;
