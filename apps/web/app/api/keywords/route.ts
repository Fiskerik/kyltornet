import { and, asc, eq, ne } from "drizzle-orm";
import { NextResponse } from "next/server";
import { ensureDatabaseReady, searchKeywords } from "@kyltornet/db";
import { hasSession } from "../../../lib/auth";
import { parseSearchKeywords } from "../../../lib/search-keywords";

export const runtime = "nodejs";

type KeywordsBody = { keywords?: unknown };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function authenticated() {
  const { cookies } = await import("next/headers");
  return hasSession(await cookies());
}

async function listKeywords() {
  const db = await ensureDatabaseReady();
  const rows = await db.select().from(searchKeywords).orderBy(asc(searchKeywords.keyword));
  return rows.map(({ id, keyword, normalizedKeyword, enabled, createdAt, updatedAt }) => ({
    id,
    keyword,
    normalizedKeyword,
    enabled,
    createdAt,
    updatedAt
  }));
}

export async function GET() {
  if (!(await authenticated())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const keywords = await listKeywords();
    return NextResponse.json({ keywords, activeKeywords: keywords.filter((keyword) => keyword.enabled) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Sökorden kunde inte hämtas" }, { status: 503 });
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
  if (!isObject(rawBody) || !Object.hasOwn(rawBody, "keywords")) {
    return NextResponse.json({ error: "Sökorden saknas" }, { status: 400 });
  }
  const body = rawBody as KeywordsBody;

  const parsed = parseSearchKeywords(body.keywords);
  if (parsed.error || !parsed.values) {
    return NextResponse.json({ error: parsed.error ?? "Sökorden är ogiltiga" }, { status: 400 });
  }

  try {
    const db = await ensureDatabaseReady();
    const now = new Date();
    const writes = [
      db
        .update(searchKeywords)
        .set({ enabled: false, updatedAt: now })
        .where(and(ne(searchKeywords.normalizedKeyword, "kyltorn"), eq(searchKeywords.enabled, true))),
      ...parsed.values.map((item) =>
        db.insert(searchKeywords).values({
          keyword: item.keyword,
          normalizedKeyword: item.normalizedKeyword,
          enabled: true,
          updatedAt: now
        }).onConflictDoUpdate({
          target: searchKeywords.normalizedKeyword,
          set: { keyword: item.keyword, enabled: true, updatedAt: now }
        })
      )
    ];
    await db.batch([writes[0]!, ...writes.slice(1)]);

    const keywords = await listKeywords();
    return NextResponse.json({ ok: true, keywords, activeKeywords: keywords.filter((keyword) => keyword.enabled) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Sökorden kunde inte sparas" }, { status: 503 });
  }
}
