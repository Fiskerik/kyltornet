import { NextResponse } from "next/server";
import { hasSession } from "../../../lib/auth";
import { appSettings, ensureDatabaseReady, municipalities, scanRuns, sources, watches } from "@kyltornet/db";
import { desc, eq } from "drizzle-orm";
import { INTERVAL_OPTIONS } from "@kyltornet/core";

export const runtime = "nodejs";

export async function PUT(request: Request) {
  const { cookies } = await import("next/headers");
  if (!(await hasSession(await cookies()))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await request.json()) as { alertEmail?: string; defaultIntervalDays?: number; watches?: Array<{ id: string; enabled: boolean; intervalDays: number }> };
  if (!body.alertEmail || !/^\S+@\S+\.\S+$/.test(body.alertEmail)) return NextResponse.json({ error: "Ogiltig e-postadress" }, { status: 400 });
  if (!INTERVAL_OPTIONS.includes(body.defaultIntervalDays as (typeof INTERVAL_OPTIONS)[number])) return NextResponse.json({ error: "Ogiltigt intervall" }, { status: 400 });
  try {
    const db = await ensureDatabaseReady();
    await db.update(appSettings).set({ alertEmail: body.alertEmail, defaultIntervalDays: body.defaultIntervalDays, updatedAt: new Date() }).where(eq(appSettings.id, 1));
    for (const watch of body.watches ?? []) {
      if (!INTERVAL_OPTIONS.includes(watch.intervalDays as (typeof INTERVAL_OPTIONS)[number])) continue;
      const relation = (await db.select({ sourceId: watches.sourceId, kind: sources.kind }).from(watches).innerJoin(sources, eq(sources.id, watches.sourceId)).where(eq(watches.id, watch.id)))[0];
      if (!relation) continue;
      const enabled = relation.kind !== "unsupported" && watch.enabled;
      await db.update(watches).set({ enabled, intervalDays: watch.intervalDays, updatedAt: new Date() }).where(eq(watches.id, watch.id));
      await db.update(sources).set({ enabled }).where(eq(sources.id, relation.sourceId));
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Databasen är inte konfigurerad" }, { status: 503 });
  }
}

export async function GET() {
  const { cookies } = await import("next/headers");
  if (!(await hasSession(await cookies()))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const db = await ensureDatabaseReady();
    const [settings, municipalityRows, latestRuns] = await Promise.all([
      db.select().from(appSettings).where(eq(appSettings.id, 1)),
      db.select({ municipality: municipalities, source: sources, watch: watches }).from(municipalities).leftJoin(sources, eq(sources.municipalityId, municipalities.id)).leftJoin(watches, eq(watches.sourceId, sources.id)),
      db.select().from(scanRuns).orderBy(desc(scanRuns.startedAt)).limit(1)
    ]);
    return NextResponse.json({ settings: settings[0] ?? null, municipalities: municipalityRows, latestRun: latestRuns[0] ?? null });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Databasen är inte konfigurerad" }, { status: 503 });
  }
}
