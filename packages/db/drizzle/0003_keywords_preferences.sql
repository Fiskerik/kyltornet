CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE app_settings
  ADD COLUMN IF NOT EXISTS dashboard_preferences jsonb;

CREATE TABLE IF NOT EXISTS search_keywords (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  keyword text NOT NULL,
  normalized_keyword text NOT NULL UNIQUE,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS record_keywords (
  record_id uuid NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  keyword_id uuid NOT NULL REFERENCES search_keywords(id) ON DELETE CASCADE,
  PRIMARY KEY (record_id, keyword_id)
);

INSERT INTO search_keywords (keyword, normalized_keyword, enabled)
VALUES ('kyltorn', 'kyltorn', true)
ON CONFLICT (normalized_keyword) DO UPDATE
SET keyword = EXCLUDED.keyword,
    enabled = true,
    updated_at = now();

INSERT INTO record_keywords (record_id, keyword_id)
SELECT records.id, search_keywords.id
FROM records CROSS JOIN search_keywords
WHERE search_keywords.normalized_keyword = 'kyltorn'
ON CONFLICT DO NOTHING;
