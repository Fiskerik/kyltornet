import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import {
  appSettings,
  DEFAULT_RESULT_PREFERENCES,
  ensureDatabaseReady,
  RESULT_COLUMN_KEYS,
  type ResultColumnKey,
  type ResultPreferences
} from "@kyltornet/db";
import { hasSession } from "../../../lib/auth";

export const runtime = "nodejs";

type ResultPreferencesBody = { visibleColumns?: unknown };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isResultColumnKey(value: string): value is ResultColumnKey {
  return (RESULT_COLUMN_KEYS as readonly string[]).includes(value);
}

export function parseResultPreferences(value: unknown): { value?: ResultPreferences; error?: string } {
  if (!Array.isArray(value)) return { error: "Kolumninställningarna måste vara en lista" };
  const visibleColumns: ResultColumnKey[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string" || !isResultColumnKey(item)) return { error: "Kolumninställningen innehåller en ogiltig kolumn" };
    if (seen.has(item)) return { error: "Kolumnerna måste vara unika" };
    seen.add(item);
    visibleColumns.push(item);
  }
  if (!seen.has("record")) return { error: "Ärendekolumnen måste visas" };
  return { value: { visibleColumns } };
}

function storedResultPreferences(value: unknown): ResultPreferences {
  const parsed = parseResultPreferences((value as ResultPreferences | undefined)?.visibleColumns);
  return parsed.value ?? { visibleColumns: [...DEFAULT_RESULT_PREFERENCES.visibleColumns] };
}

async function authenticated() {
  const { cookies } = await import("next/headers");
  return hasSession(await cookies());
}

export async function GET() {
  if (!(await authenticated())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const db = await ensureDatabaseReady();
    const row = (await db.select({ resultPreferences: appSettings.resultPreferences }).from(appSettings).where(eq(appSettings.id, 1)).limit(1))[0];
    return NextResponse.json({ resultPreferences: storedResultPreferences(row?.resultPreferences) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Kolumninställningarna kunde inte hämtas" }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  if (!(await authenticated())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Ogiltig JSON" }, { status: 400 });
  }
  if (!isObject(rawBody) || !Object.hasOwn(rawBody, "visibleColumns")) {
    return NextResponse.json({ error: "Kolumninställningarna saknas" }, { status: 400 });
  }
  const body = rawBody as ResultPreferencesBody;
  const parsed = parseResultPreferences(body.visibleColumns);
  if (parsed.error || !parsed.value) {
    return NextResponse.json({ error: parsed.error ?? "Kolumninställningarna är ogiltiga" }, { status: 400 });
  }
  try {
    const db = await ensureDatabaseReady();
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx.insert(appSettings).values({ id: 1, resultPreferences: parsed.value, updatedAt: now }).onConflictDoUpdate({
        target: appSettings.id,
        set: { resultPreferences: parsed.value, updatedAt: now }
      });
    });
    return NextResponse.json({ ok: true, resultPreferences: parsed.value });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Kolumninställningarna kunde inte sparas" }, { status: 503 });
  }
}
