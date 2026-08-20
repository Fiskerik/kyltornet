import { NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { categories, ensureDatabaseReady, recordCategories, recordLocations, records } from "@kyltornet/db";
import { hasSession } from "../../../../lib/auth";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ recordId: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  const { cookies } = await import("next/headers");
  if (!(await hasSession(await cookies()))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { recordId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(recordId)) return NextResponse.json({ error: "Ogiltigt ärende-id" }, { status: 400 });
  const body = (await request.json().catch(() => ({}))) as { archived?: unknown; categoryIds?: unknown; operationalStatus?: unknown };
  try {
    const db = await ensureDatabaseReady();
    const exists = (await db.select({ id: records.id }).from(records).where(eq(records.id, recordId)).limit(1))[0];
    if (!exists) return NextResponse.json({ error: "Ärendet hittades inte" }, { status: 404 });
    if (typeof body.archived === "boolean") {
      await db.update(records).set({ archivedAt: body.archived ? new Date() : null, updatedAt: new Date() }).where(eq(records.id, recordId));
    }
    if (Array.isArray(body.categoryIds)) {
      const requested = [...new Set(body.categoryIds.filter((value): value is string => typeof value === "string"))].slice(0, 30);
      const valid = requested.length ? await db.select({ id: categories.id }).from(categories).where(inArray(categories.id, requested)) : [];
      await db.delete(recordCategories).where(eq(recordCategories.recordId, recordId));
      if (valid.length) await db.insert(recordCategories).values(valid.map(({ id }) => ({ recordId, categoryId: id }))).onConflictDoNothing();
    }
    if (body.operationalStatus === null || body.operationalStatus === "active") {
      await db.insert(recordLocations).values({ recordId, operationalStatus: body.operationalStatus, geocodeStatus: "pending" }).onConflictDoUpdate({
        target: recordLocations.recordId,
        set: { operationalStatus: body.operationalStatus, updatedAt: new Date() }
      });
    }
    const [record, assigned] = await Promise.all([
      db.select().from(records).where(eq(records.id, recordId)).limit(1),
      db.select({ id: categories.id, name: categories.name }).from(recordCategories).innerJoin(categories, eq(categories.id, recordCategories.categoryId)).where(eq(recordCategories.recordId, recordId))
    ]);
    return NextResponse.json({ record: record[0], categories: assigned });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Ärendet kunde inte uppdateras" }, { status: 503 });
  }
}
