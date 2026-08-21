import { relations } from "drizzle-orm";
import {
  boolean,
  date,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid
} from "drizzle-orm/pg-core";

export type DashboardPreferences = {
  nameFilter: string;
  countyFilter: string;
  activeFilter: "all" | "active" | "inactive";
  intervalFilter: "all" | "1" | "3" | "7" | "14" | "30";
  statusFilter: string;
  sortKey: "name" | "county" | "enabled" | "intervalDays" | "status";
  sortDirection: "asc" | "desc";
};

export const RESULT_COLUMN_KEYS = [
  "municipality",
  "status",
  "record",
  "date",
  "documents",
  "keywords",
  "categories",
  "actions"
] as const;

export type ResultColumnKey = (typeof RESULT_COLUMN_KEYS)[number];

export type ResultPreferences = {
  visibleColumns: ResultColumnKey[];
};

export const DEFAULT_RESULT_PREFERENCES: ResultPreferences = {
  visibleColumns: [...RESULT_COLUMN_KEYS]
};

export const DEFAULT_DASHBOARD_PREFERENCES: DashboardPreferences = {
  nameFilter: "",
  countyFilter: "all",
  activeFilter: "all",
  intervalFilter: "all",
  statusFilter: "all",
  sortKey: "name",
  sortDirection: "asc"
};

export const appSchemaState = pgTable("app_schema_state", {
  id: integer("id").primaryKey().default(1),
  version: integer("version").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const appSettings = pgTable("app_settings", {
  id: integer("id").primaryKey().default(1),
  alertEmail: text("alert_email"),
  defaultIntervalDays: integer("default_interval_days").notNull().default(7),
  baselineStart: date("baseline_start").notNull().default("2024-02-01"),
  dashboardPreferences: jsonb("dashboard_preferences").$type<DashboardPreferences>(),
  resultPreferences: jsonb("result_preferences").$type<ResultPreferences>(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const municipalities = pgTable("municipalities", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  county: text("county").notNull().default("Stockholms län"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const sources = pgTable("sources", {
  id: text("id").primaryKey(),
  municipalityId: text("municipality_id")
    .notNull()
    .references(() => municipalities.id),
  kind: text("kind").notNull(),
  baseUrl: text("base_url"),
  enabled: boolean("enabled").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const watches = pgTable(
  "watches",
  {
    id: text("id").primaryKey(),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id),
    enabled: boolean("enabled").notNull().default(false),
    intervalDays: integer("interval_days").notNull().default(7),
    nextRunAt: timestamp("next_run_at", { withTimezone: true }),
    baselineCompletedAt: timestamp("baseline_completed_at", { withTimezone: true }),
    keywordBackfillCompletedAt: timestamp("keyword_backfill_completed_at", { withTimezone: true }),
    consecutiveFailures: integer("consecutive_failures").notNull().default(0),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    lastError: text("last_error"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => ({ sourceUnique: uniqueIndex("watches_source_unique").on(table.sourceId) })
);

export const runRequests = pgTable("run_requests", {
  id: uuid("id").defaultRandom().primaryKey(),
  sourceId: text("source_id").references(() => sources.id),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
  status: text("status").notNull().default("pending")
});

export const scannerLeases = pgTable("scanner_leases", {
  sourceId: text("source_id")
    .primaryKey()
    .references(() => sources.id, { onDelete: "cascade" }),
  ownerId: uuid("owner_id").notNull(),
  lockedUntil: timestamp("locked_until", { withTimezone: true }).notNull()
});

export const scanRuns = pgTable("scan_runs", {
  id: uuid("id").defaultRandom().primaryKey(),
  batchKey: text("batch_key").notNull(),
  sourceId: text("source_id")
    .notNull()
    .references(() => sources.id),
  mode: text("mode").notNull(),
  status: text("status").notNull().default("running"),
  fromDate: date("from_date").notNull(),
  toDate: date("to_date").notNull(),
  discoveredCount: integer("discovered_count").notNull().default(0),
  newCount: integer("new_count").notNull().default(0),
  errorMessage: text("error_message"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true })
}, (table) => ({
  batchSourceUnique: uniqueIndex("scan_runs_batch_source_unique").on(table.batchKey, table.sourceId)
}));

export const scanItems = pgTable("scan_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  runId: uuid("run_id")
    .notNull()
    .references(() => scanRuns.id),
  externalId: text("external_id").notNull(),
  contentHash: text("content_hash").notNull(),
  snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
}, (table) => ({
  runExternalUnique: uniqueIndex("scan_items_run_external_unique").on(table.runId, table.externalId)
}));

export const records = pgTable(
  "records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id),
    externalId: text("external_id").notNull(),
    municipalityId: text("municipality_id")
      .notNull()
      .references(() => municipalities.id),
    diaryNumber: text("diary_number"),
    title: text("title").notNull(),
    status: text("status"),
    registeredDate: date("registered_date"),
    classificationCode: text("classification_code"),
    sourceUrl: text("source_url").notNull(),
    confidence: text("confidence").notNull(),
    contentHash: text("content_hash").notNull(),
    rawMetadata: jsonb("raw_metadata").$type<Record<string, unknown>>().notNull().default({}),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => ({ externalUnique: uniqueIndex("records_source_external_unique").on(table.sourceId, table.externalId) })
);

export const searchKeywords = pgTable(
  "search_keywords",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    keyword: text("keyword").notNull(),
    normalizedKeyword: text("normalized_keyword").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => ({ normalizedUnique: uniqueIndex("search_keywords_normalized_unique").on(table.normalizedKeyword) })
);

export const recordKeywords = pgTable(
  "record_keywords",
  {
    recordId: uuid("record_id")
      .notNull()
      .references(() => records.id, { onDelete: "cascade" }),
    keywordId: uuid("keyword_id")
      .notNull()
      .references(() => searchKeywords.id, { onDelete: "cascade" })
  },
  (table) => ({ itemPk: primaryKey({ columns: [table.recordId, table.keywordId] }) })
);

export const categories = pgTable("categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  isSystem: boolean("is_system").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const recordCategories = pgTable(
  "record_categories",
  {
    recordId: uuid("record_id")
      .notNull()
      .references(() => records.id, { onDelete: "cascade" }),
    categoryId: text("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" })
  },
  (table) => ({ itemPk: primaryKey({ columns: [table.recordId, table.categoryId] }) })
);

export const recordLocations = pgTable("record_locations", {
  recordId: uuid("record_id")
    .primaryKey()
    .references(() => records.id, { onDelete: "cascade" }),
  address: text("address"),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  geocodeStatus: text("geocode_status").notNull().default("pending"),
  geocodeProvider: text("geocode_provider"),
  operationalStatus: text("operational_status"),
  geocodedAt: timestamp("geocoded_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const recordVersions = pgTable("record_versions", {
  id: uuid("id").defaultRandom().primaryKey(),
  recordId: uuid("record_id")
    .notNull()
    .references(() => records.id),
  contentHash: text("content_hash").notNull(),
  snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const recordDocuments = pgTable(
  "record_documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    recordId: uuid("record_id")
      .notNull()
      .references(() => records.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    type: text("type"),
    subtitle: text("subtitle"),
    status: text("status"),
    statusDate: date("status_date"),
    requestUrl: text("request_url").notNull(),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => ({
    recordExternalUnique: uniqueIndex("record_documents_record_external_unique").on(table.recordId, table.externalId)
  })
);

export const notificationBatches = pgTable(
  "notification_batches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    batchKey: text("batch_key").notNull(),
    recipient: text("recipient").notNull(),
    status: text("status").notNull().default("pending"),
    providerId: text("provider_id"),
    idempotencyKey: text("idempotency_key").notNull(),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp("sent_at", { withTimezone: true })
  },
  (table) => ({ batchUnique: uniqueIndex("notification_batch_unique").on(table.batchKey, table.recipient) })
);

export const notificationItems = pgTable(
  "notification_items",
  {
    batchId: uuid("batch_id")
      .notNull()
      .references(() => notificationBatches.id),
    recordId: uuid("record_id")
      .notNull()
      .references(() => records.id)
  },
  (table) => ({ itemPk: primaryKey({ columns: [table.batchId, table.recordId] }) })
);

export const sourceRelations = relations(sources, ({ one, many }) => ({
  municipality: one(municipalities, { fields: [sources.municipalityId], references: [municipalities.id] }),
  watch: one(watches),
  runs: many(scanRuns),
  records: many(records)
}));

export const watchRelations = relations(watches, ({ one }) => ({
  source: one(sources, { fields: [watches.sourceId], references: [sources.id] })
}));

export const recordRelations = relations(records, ({ one, many }) => ({
  source: one(sources, { fields: [records.sourceId], references: [sources.id] }),
  municipality: one(municipalities, { fields: [records.municipalityId], references: [municipalities.id] }),
  versions: many(recordVersions),
  documents: many(recordDocuments),
  categories: many(recordCategories),
  keywords: many(recordKeywords),
  location: one(recordLocations)
}));

export const recordLocationRelations = relations(recordLocations, ({ one }) => ({
  record: one(records, { fields: [recordLocations.recordId], references: [records.id] })
}));

export const categoryRelations = relations(categories, ({ many }) => ({
  records: many(recordCategories)
}));

export const recordCategoryRelations = relations(recordCategories, ({ one }) => ({
  record: one(records, { fields: [recordCategories.recordId], references: [records.id] }),
  category: one(categories, { fields: [recordCategories.categoryId], references: [categories.id] })
}));

export const searchKeywordRelations = relations(searchKeywords, ({ many }) => ({
  records: many(recordKeywords)
}));

export const recordKeywordRelations = relations(recordKeywords, ({ one }) => ({
  record: one(records, { fields: [recordKeywords.recordId], references: [records.id] }),
  keyword: one(searchKeywords, { fields: [recordKeywords.keywordId], references: [searchKeywords.id] })
}));

export const recordDocumentRelations = relations(recordDocuments, ({ one }) => ({
  record: one(records, { fields: [recordDocuments.recordId], references: [records.id] })
}));

export const notificationRelations = relations(notificationBatches, ({ many }) => ({
  items: many(notificationItems)
}));
