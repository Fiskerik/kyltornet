CREATE TABLE IF NOT EXISTS app_schema_state (
  id integer PRIMARY KEY DEFAULT 1,
  version integer NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
