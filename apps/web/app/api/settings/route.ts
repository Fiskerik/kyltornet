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
import { asc, desc, eq } from "drizzle-orm";
import { INTERVAL_OPTIONS } from "@kyltornet/core";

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

function normalizedKeyword(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("sv-SE");
}

function parseKeywords(value: unknown, fallback: string[]): { values?: Array<{ keyword: string; normalizedKeyword: string }>; error?: string } {
  if (value === undefined) value = fallback;
  if (!Array.isArray(value)) return { error: "Sökorden måste vara en lista" };
  const seen = new Set<string>();
  const parsed: Array<{ keyword: string; normalizedKeyword: string }> = [];
  for (const item of value) {
    if (typeof item !== "string") return { error: "Varje sökord måste vara text" };
    const keyword = item.trim().replace(/\s+/g, " ");
    if (keyword.length < 2 || keyword.length > 80) return { error: "Sökord måste vara mellan 2 och 80 tecken" };
    const normalized = normalizedKeyword(keyword);
    if (seen.has(normalized)) return { error: "Sökorden måste vara unika (oberoende av versaler)" };
    seen.add(normalized);
    parsed.push({ keyword, normalizedKeyword: normalized });
  }
  if (parsed.length > 20) return { error: "Du kan ha högst 20 aktiva sökord" };
  if (!seen.has("kyltorn")) return { error: "Sökordet kyltorn måste finnas" };
  return { values: parsed };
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
    const keywordResult = parseKeywords(body.keywords, currentKeywords.length ? currentKeywords : ["kyltorn"]);
    if (keywordResult.error || !keywordResult.values) return NextResponse.json({ error: keywordResult.error ?? "Sökorden är ogiltiga" }, { status: 400 });
    const preferenceResult = parsePreferences(body.dashboardPreferences, storedPreferences(existingSettings[0]?.dashboardPreferences));
    if (preferenceResult.error || !preferenceResult.value) return NextResponse.json({ error: preferenceResult.error ?? "Tabellinställningarna är ogiltiga" }, { status: 400 });

    const keywordValues = keywordResult.values;
    const dashboardPreferences = preferenceResult.value;
    const alertEmail = body.alertEmail;
    const defaultIntervalDays = body.defaultIntervalDays as (typeof INTERVAL_OPTIONS)[number];
    const now = new Date();
    await db.transaction(async (tx) => {
      for (const desired of keywordValues) {
        await tx.insert(searchKeywords).values({ keyword: desired.keyword, normalizedKeyword: desired.normalizedKeyword, enabled: true, updatedAt: now }).onConflictDoUpdate({
          target: searchKeywords.normalizedKeyword,
          set: { keyword: desired.keyword, enabled: true, updatedAt: now }
        });
      }
      const desiredNormalized = new Set(keywordValues.map((item) => item.normalizedKeyword));
      for (const existing of existingKeywords) {
        if (existing.normalizedKeyword !== "kyltorn" && !desiredNormalized.has(existing.normalizedKeyword) && existing.enabled) {
          await tx.update(searchKeywords).set({ enabled: false, updatedAt: now }).where(eq(searchKeywords.id, existing.id));
        }
      }
      await tx.insert(appSettings).values({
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
      });
      for (const watch of (body.watches ?? []) as Array<Record<string, unknown>>) {
        if (typeof watch.id !== "string" || typeof watch.enabled !== "boolean" || !INTERVAL_OPTIONS.includes(watch.intervalDays as (typeof INTERVAL_OPTIONS)[number])) continue;
        const relation = (await tx.select({ sourceId: watches.sourceId, kind: sources.kind }).from(watches).innerJoin(sources, eq(sources.id, watches.sourceId)).where(eq(watches.id, watch.id)))[0];
        if (!relation) continue;
        const enabled = relation.kind !== "unsupported" && watch.enabled;
        await tx.update(watches).set({ enabled, intervalDays: watch.intervalDays as number, updatedAt: now }).where(eq(watches.id, watch.id));
        await tx.update(sources).set({ enabled }).where(eq(sources.id, relation.sourceId));
      }
    });
    const activeKeywords = keywordValues.map((item) => item.keyword);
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
