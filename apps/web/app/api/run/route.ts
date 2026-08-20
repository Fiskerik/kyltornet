import { NextResponse } from "next/server";
import { hasSession } from "../../../lib/auth";
import { createDb, runRequests } from "@kyltornet/db";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const { cookies } = await import("next/headers");
  if (!(await hasSession(await cookies()))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = (await request.json().catch(() => ({}))) as { sourceId?: string };
    const db = createDb();
    const result = await db.insert(runRequests).values({ sourceId: body.sourceId ?? null }).returning({ id: runRequests.id });
    return NextResponse.json({ ok: true, requestId: result[0]?.id });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Kunde inte skapa körning" }, { status: 503 });
  }
}
