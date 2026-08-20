import { NextResponse } from "next/server";
import { hasSession } from "../../../lib/auth";
import { ensureDatabaseReady, runRequests, sources } from "@kyltornet/db";
import { runScanner } from "@kyltornet/scanner";
import { eq } from "drizzle-orm";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request) {
  const { cookies } = await import("next/headers");
  if (!(await hasSession(await cookies()))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = (await request.json().catch(() => ({}))) as { sourceId?: unknown };
    const db = await ensureDatabaseReady();
    const sourceId = typeof body.sourceId === "string" && body.sourceId.length <= 100 ? body.sourceId : null;
    if (body.sourceId !== undefined && !sourceId) {
      return NextResponse.json({ error: "Ogiltig källa" }, { status: 400 });
    }
    if (sourceId) {
      const source = (await db.select().from(sources).where(eq(sources.id, sourceId)).limit(1))[0];
      if (!source || !source.enabled || source.kind === "unsupported") {
        return NextResponse.json({ error: "Källan är inte aktiverad för automatisk hämtning" }, { status: 400 });
      }
    }
    const requestRow = await db.insert(runRequests).values({ sourceId }).returning({ id: runRequests.id });
    const result = await runScanner();
    if (result.failures.length) {
      return NextResponse.json({
        ok: false,
        requestId: requestRow[0]?.id,
        result,
        error: `Körningen misslyckades för ${result.failures.map((failure) => failure.sourceId).join(", ")}`
      }, { status: 502 });
    }
    return NextResponse.json({ ok: true, requestId: requestRow[0]?.id, result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Okänt fel";
    console.error(JSON.stringify({ event: "manual_scan_failed", message }));
    const databaseMissing = !process.env.DATABASE_URL;
    return NextResponse.json({
      error: databaseMissing
        ? "Neon-databasen är inte kopplad. Lägg till DATABASE_URL i Vercel och gör en ny deployment."
        : `Körningen kunde inte slutföras: ${message}`,
      code: databaseMissing ? "DATABASE_NOT_CONFIGURED" : "SCAN_FAILED"
    }, { status: 503 });
  }
}
