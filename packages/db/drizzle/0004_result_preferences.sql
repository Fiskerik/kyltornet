ALTER TABLE app_settings
  ADD COLUMN IF NOT EXISTS result_preferences jsonb;
