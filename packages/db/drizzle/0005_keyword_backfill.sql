ALTER TABLE watches
  ADD COLUMN IF NOT EXISTS keyword_backfill_completed_at timestamptz;
