import { NextResponse } from "next/server";
import { runScanner } from "@kyltornet/scanner";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET saknas" }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runScanner();
    return NextResponse.json({ ok: result.failures.length === 0, result }, { status: result.failures.length ? 502 : 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Okänt fel";
    console.error(JSON.stringify({ event: "scheduled_scan_failed", message }));
    return NextResponse.json({ error: "Den schemalagda körningen misslyckades" }, { status: 503 });
  }
}
