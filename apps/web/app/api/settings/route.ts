import { NextResponse } from "next/server";
import { hasSession } from "../../../lib/auth";
import {
  DEFAULT_DASHBOARD_PREFERENCES,
  appSettings,
  ensureDatabaseReady,
  municipalities,
  scanRuns,
  searchKeywords,
  sources,
  watches,
  type DashboardPreferences
} from "@kyltornet/db";
import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { INTERVAL_OPTIONS } from "@kyltornet/core";
import { parseSearchKeywords } from "../../../lib/search-keywords";

export const runtime = "nodejs";

const ACTIVE_FILTERS = new Set(["all", "active", "inactive"]);
const INTERVAL_FILTERS = new Set(["all", ...INTERVAL_OPTIONS.map(String)]);
const SORT_KEYS = new Set(["name", "county", "enabled", "intervalDays", "status"]);
const SORT_DIRECTIONS = new Set(["asc", "desc"]);

type SettingsBody = {
  alertEmail?: unknown;
  defaultIntervalDays?: unknown;
  watches?: unknown;
  keywords?: unknown;
  dashboardPreferences?: unknown;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parsePreferences(value: unknown, fallback: DashboardPreferences): { value?: DashboardPreferences; error?: string } {
  if (value === undefined) return { value: fallback };
  if (!isObject(value)) return { error: "Inställningarna för tabellen är ogiltiga" };
  const candidate = { ...fallback, ...value } as Record<string, unknown>;
  if (typeof candidate.nameFilter !== "string" || candidate.nameFilter.length > 160) return { error: "Kommunfiltret är ogiltigt" };
  if (typeof candidate.countyFilter !== "string" || candidate.countyFilter.length > 160) return { error: "Länsfiltret är ogiltigt" };
  if (typeof candidate.statusFilter !== "string" || candidate.statusFilter.length > 200) return { error: "Statusfiltret är ogiltigt" };
  if (typeof candidate.activeFilter !== "string" || !ACTIVE_FILTERS.has(candidate.activeFilter)) return { error: "Aktivfiltret är ogiltigt" };
  if (typeof candidate.intervalFilter !== "string" || !INTERVAL_FILTERS.has(candidate.intervalFilter)) return { error: "Intervallfiltret är ogiltigt" };
  if (typeof candidate.sortKey !== "string" || !SORT_KEYS.has(candidate.sortKey)) return { error: "Sorteringskolumnen är ogiltig" };
  if (typeof candidate.sortDirection !== "string" || !SORT_DIRECTIONS.has(candidate.sortDirection)) return { error: "Sorteringsriktningen är ogiltig" };
  return {
    value: {
      nameFilter: candidate.nameFilter,
      countyFilter: candidate.countyFilter,
      activeFilter: candidate.activeFilter as DashboardPreferences["activeFilter"],
      intervalFilter: candidate.intervalFilter as DashboardPreferences["intervalFilter"],
      statusFilter: candidate.statusFilter,
      sortKey: candidate.sortKey as DashboardPreferences["sortKey"],
      sortDirection: candidate.sortDirection as DashboardPreferences["sortDirection"]
    }
  };
}

function storedPreferences(value: unknown): DashboardPreferences {
  const parsed = parsePreferences(value, DEFAULT_DASHBOARD_PREFERENCES);
  return parsed.value ?? DEFAULT_DASHBOARD_PREFERENCES;
}

export async function PUT(request: Request) {
  const { cookies } = await import("next/headers");
  if (!(await hasSession(await cookies()))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = (await request.json()) as SettingsBody;
    if (typeof body.alertEmail !== "string" || !/^\S+@\S+\.\S+$/.test(body.alertEmail)) {
      return NextResponse.json({ error: "Ogiltig e-postadress" }, { status: 400 });
    }
    if (!INTERVAL_OPTIONS.includes(body.defaultIntervalDays as (typeof INTERVAL_OPTIONS)[number])) {
      return NextResponse.json({ error: "Ogiltigt intervall" }, { status: 400 });
    }
    if (body.watches !== undefined && !Array.isArray(body.watches)) {
      return NextResponse.json({ error: "Kommuninställningarna är ogiltiga" }, { status: 400 });
    }
    const db = await ensureDatabaseReady();
    const [existingSettings, existingKeywords] = await Promise.all([
      db.select().from(appSettings).where(eq(appSettings.id, 1)),
      db.select().from(searchKeywords).orderBy(asc(searchKeywords.keyword))
    ]);
    const currentKeywords = existingKeywords.filter((item) => item.enabled).map((item) => item.keyword);
    const keywordResult = body.keywords === undefined ? undefined : parseSearchKeywords(body.keywords);
    if (keywordResult?.error || (keywordResult && !keywordResult.values)) {
      return NextResponse.json({ error: keywordResult.error ?? "Sökorden är ogiltiga" }, { status: 400 });
    }
    const preferenceResult = parsePreferences(body.dashboardPreferences, storedPreferences(existingSettings[0]?.dashboardPreferences));
    if (preferenceResult.error || !preferenceResult.value) return NextResponse.json({ error: preferenceResult.error ?? "Tabellinställningarna är ogiltiga" }, { status: 400 });

    const keywordValues = keywordResult?.values;
    const dashboardPreferences = preferenceResult.value;
    const alertEmail = body.alertEmail;
    const defaultIntervalDays = body.defaultIntervalDays as (typeof INTERVAL_OPTIONS)[number];
    const now = new Date();
    const requestedWatches = ((body.watches ?? []) as Array<Record<string, unknown>>).filter(
      (watch) =>
        typeof watch.id === "string" &&
        typeof watch.enabled === "boolean" &&
        INTERVAL_OPTIONS.includes(watch.intervalDays as (typeof INTERVAL_OPTIONS)[number])
    );
    const requestedWatchIds = [...new Set(requestedWatches.map((watch) => watch.id as string))];
    const watchRelations = requestedWatchIds.length > 0
      ? await db
          .select({ watchId: watches.id, sourceId: watches.sourceId, kind: sources.kind })
          .from(watches)
          .innerJoin(sources, eq(sources.id, watches.sourceId))
          .where(inArray(watches.id, requestedWatchIds))
      : [];
    const relationByWatchId = new Map(watchRelations.map((relation) => [relation.watchId, relation]));

    const writes = [
      ...(keywordValues
        ? [
            db
              .update(searchKeywords)
              .set({ enabled: false, updatedAt: now })
              .where(and(ne(searchKeywords.normalizedKeyword, "kyltorn"), eq(searchKeywords.enabled, true)))
          ]
        : []),
      ...(keywordValues ?? []).map((desired) =>
        db.insert(searchKeywords).values({ keyword: desired.keyword, normalizedKeyword: desired.normalizedKeyword, enabled: true, updatedAt: now }).onConflictDoUpdate({
            target: searchKeywords.normalizedKeyword,
            set: { keyword: desired.keyword, enabled: true, updatedAt: now }
          })
      ),
      db.insert(appSettings).values({
        id: 1,
        alertEmail,
        defaultIntervalDays,
        dashboardPreferences,
        updatedAt: now
      }).onConflictDoUpdate({
        target: appSettings.id,
        set: {
          alertEmail,
          defaultIntervalDays,
          dashboardPreferences,
          updatedAt: now
        }
      }),
      ...requestedWatches.flatMap((watch) => {
        const relation = relationByWatchId.get(watch.id as string);
        if (!relation) return [];
        const enabled = relation.kind !== "unsupported" && (watch.enabled as boolean);
        return [
          db.update(watches).set({ enabled, intervalDays: watch.intervalDays as number, updatedAt: now }).where(eq(watches.id, watch.id as string)),
          db.update(sources).set({ enabled }).where(eq(sources.id, relation.sourceId))
        ];
      })
    ];
    await db.batch([writes[0]!, ...writes.slice(1)]);
    const activeKeywords = keywordValues?.map((item) => item.keyword) ?? currentKeywords;
    return NextResponse.json({ ok: true, keywords: activeKeywords, dashboardPreferences });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Databasen är inte konfigurerad" }, { status: 503 });
  }
}

export async function GET() {
  const { cookies } = await import("next/headers");
  if (!(await hasSession(await cookies()))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const db = await ensureDatabaseReady();
    const [settings, municipalityRows, latestRuns, keywordRows] = await Promise.all([
      db.select().from(appSettings).where(eq(appSettings.id, 1)),
      db.select({ municipality: municipalities, source: sources, watch: watches }).from(municipalities).leftJoin(sources, eq(sources.municipalityId, municipalities.id)).leftJoin(watches, eq(watches.sourceId, sources.id)),
      db.select().from(scanRuns).orderBy(desc(scanRuns.startedAt)).limit(1),
      db.select().from(searchKeywords).orderBy(asc(searchKeywords.keyword))
    ]);
    const setting = settings[0] ?? null;
    const normalizedSettings = setting ? { ...setting, dashboardPreferences: storedPreferences(setting.dashboardPreferences) } : null;
    return NextResponse.json({
      settings: normalizedSettings,
      keywords: keywordRows.filter((keyword) => keyword.enabled).map((keyword) => keyword.keyword),
      municipalities: municipalityRows,
      latestRun: latestRuns[0] ?? null
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Databasen är inte konfigurerad" }, { status: 503 });
  }
}
