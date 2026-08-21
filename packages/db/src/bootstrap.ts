import { eq, sql } from "drizzle-orm";
import { createDb, type Database } from "./client";
import { seedDatabase } from "./seed";
import { appSchemaState } from "./schema";

// Bump this whenever schemaStatements or seed behavior requires a new production bootstrap.
const CURRENT_SCHEMA_VERSION = 6;
const schemaStateStatement = `CREATE TABLE IF NOT EXISTS app_schema_state (id integer PRIMARY KEY DEFAULT 1, version integer NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`;

const schemaStatements = [
  schemaStateStatement,
  `CREATE EXTENSION IF NOT EXISTS pgcrypto`,
  `CREATE TABLE IF NOT EXISTS app_settings (id integer PRIMARY KEY DEFAULT 1, alert_email text, default_interval_days integer NOT NULL DEFAULT 7, baseline_start date NOT NULL DEFAULT '2024-02-01', dashboard_preferences jsonb, result_preferences jsonb, updated_at timestamptz NOT NULL DEFAULT now())`,
  `ALTER TABLE app_settings ADD COLUMN IF NOT EXISTS dashboard_preferences jsonb`,
  `ALTER TABLE app_settings ADD COLUMN IF NOT EXISTS result_preferences jsonb`,
  `CREATE TABLE IF NOT EXISTS municipalities (id text PRIMARY KEY, name text NOT NULL, county text NOT NULL DEFAULT 'Stockholms län', created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS sources (id text PRIMARY KEY, municipality_id text NOT NULL REFERENCES municipalities(id), kind text NOT NULL, base_url text, enabled boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS watches (id text PRIMARY KEY, source_id text NOT NULL UNIQUE REFERENCES sources(id), enabled boolean NOT NULL DEFAULT false, interval_days integer NOT NULL DEFAULT 7, next_run_at timestamptz, baseline_completed_at timestamptz, keyword_backfill_completed_at timestamptz, consecutive_failures integer NOT NULL DEFAULT 0, last_success_at timestamptz, last_error text, updated_at timestamptz NOT NULL DEFAULT now())`,
  `ALTER TABLE watches ADD COLUMN IF NOT EXISTS keyword_backfill_completed_at timestamptz`,
  `CREATE TABLE IF NOT EXISTS run_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), source_id text REFERENCES sources(id), requested_at timestamptz NOT NULL DEFAULT now(), status text NOT NULL DEFAULT 'pending')`,
  `CREATE TABLE IF NOT EXISTS scanner_leases (source_id text PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE, owner_id uuid NOT NULL, locked_until timestamptz NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS scan_runs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), batch_key text NOT NULL, source_id text NOT NULL REFERENCES sources(id), mode text NOT NULL, status text NOT NULL DEFAULT 'running', from_date date NOT NULL, to_date date NOT NULL, discovered_count integer NOT NULL DEFAULT 0, new_count integer NOT NULL DEFAULT 0, error_message text, started_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz, UNIQUE(batch_key, source_id))`,
  `CREATE TABLE IF NOT EXISTS scan_items (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), run_id uuid NOT NULL REFERENCES scan_runs(id), external_id text NOT NULL, content_hash text NOT NULL, snapshot jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(run_id, external_id))`,
  `CREATE TABLE IF NOT EXISTS records (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), source_id text NOT NULL REFERENCES sources(id), external_id text NOT NULL, municipality_id text NOT NULL REFERENCES municipalities(id), diary_number text, title text NOT NULL, status text, registered_date date, classification_code text, source_url text NOT NULL, confidence text NOT NULL, content_hash text NOT NULL, raw_metadata jsonb NOT NULL DEFAULT '{}'::jsonb, archived_at timestamptz, first_seen_at timestamptz NOT NULL DEFAULT now(), last_seen_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(source_id, external_id))`,
  `ALTER TABLE records ADD COLUMN IF NOT EXISTS archived_at timestamptz`,
  `CREATE TABLE IF NOT EXISTS search_keywords (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), keyword text NOT NULL, normalized_keyword text NOT NULL UNIQUE, enabled boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS record_keywords (record_id uuid NOT NULL REFERENCES records(id) ON DELETE CASCADE, keyword_id uuid NOT NULL REFERENCES search_keywords(id) ON DELETE CASCADE, PRIMARY KEY (record_id, keyword_id))`,
  `CREATE TABLE IF NOT EXISTS categories (id text PRIMARY KEY, name text NOT NULL, slug text NOT NULL UNIQUE, is_system boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS record_categories (record_id uuid NOT NULL REFERENCES records(id) ON DELETE CASCADE, category_id text NOT NULL REFERENCES categories(id) ON DELETE CASCADE, PRIMARY KEY (record_id, category_id))`,
  `CREATE TABLE IF NOT EXISTS record_locations (record_id uuid PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE, address text, latitude double precision, longitude double precision, geocode_status text NOT NULL DEFAULT 'pending', geocode_provider text, operational_status text, geocoded_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS record_versions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), record_id uuid NOT NULL REFERENCES records(id), content_hash text NOT NULL, snapshot jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS record_documents (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), record_id uuid NOT NULL REFERENCES records(id) ON DELETE CASCADE, external_id text NOT NULL, type text, subtitle text, status text, status_date date, request_url text NOT NULL, first_seen_at timestamptz NOT NULL DEFAULT now(), last_seen_at timestamptz NOT NULL DEFAULT now(), UNIQUE(record_id, external_id))`,
  `CREATE TABLE IF NOT EXISTS notification_batches (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), batch_key text NOT NULL, recipient text NOT NULL, status text NOT NULL DEFAULT 'pending', provider_id text, idempotency_key text NOT NULL, error_message text, created_at timestamptz NOT NULL DEFAULT now(), sent_at timestamptz, UNIQUE(batch_key, recipient))`,
  `CREATE TABLE IF NOT EXISTS notification_items (batch_id uuid NOT NULL REFERENCES notification_batches(id), record_id uuid NOT NULL REFERENCES records(id), PRIMARY KEY (batch_id, record_id))`
] as const;

let initialization: Promise<Database> | undefined;

async function initializeDatabase(): Promise<Database> {
  const db = createDb();
  let state: { version: number } | undefined;
  try {
    state = (await db.select({ version: appSchemaState.version }).from(appSchemaState).where(eq(appSchemaState.id, 1)).limit(1))[0];
  } catch {
    // Existing installations predate the fast schema marker. Create it once, then run the full bootstrap below.
    await db.execute(sql.raw(schemaStateStatement));
  }
  if (state && state.version >= CURRENT_SCHEMA_VERSION) return db;
  for (const statement of schemaStatements) await db.execute(sql.raw(statement));
  await seedDatabase(db);
  await db.insert(appSchemaState).values({ id: 1, version: CURRENT_SCHEMA_VERSION }).onConflictDoUpdate({
    target: appSchemaState.id,
    set: { version: CURRENT_SCHEMA_VERSION, updatedAt: new Date() }
  });
  return db;
}

export function ensureDatabaseReady(): Promise<Database> {
  initialization ??= initializeDatabase().catch((error) => {
    initialization = undefined;
    throw error;
  });
  return initialization;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

export { schemaStatements };
