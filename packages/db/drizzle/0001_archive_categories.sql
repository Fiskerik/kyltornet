ALTER TABLE "records" ADD COLUMN IF NOT EXISTS "archived_at" timestamp with time zone;

CREATE TABLE IF NOT EXISTS "categories" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "slug" text NOT NULL UNIQUE,
  "is_system" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "record_categories" (
  "record_id" uuid NOT NULL REFERENCES "records"("id") ON DELETE cascade,
  "category_id" text NOT NULL REFERENCES "categories"("id") ON DELETE cascade,
  CONSTRAINT "record_categories_record_id_category_id_pk" PRIMARY KEY("record_id", "category_id")
);

CREATE TABLE IF NOT EXISTS "record_locations" (
  "record_id" uuid PRIMARY KEY NOT NULL REFERENCES "records"("id") ON DELETE cascade,
  "address" text,
  "latitude" double precision,
  "longitude" double precision,
  "geocode_status" text DEFAULT 'pending' NOT NULL,
  "geocode_provider" text,
  "operational_status" text,
  "geocoded_at" timestamp with time zone,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
