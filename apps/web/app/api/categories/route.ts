import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { categories, ensureDatabaseReady } from "@kyltornet/db";
import { hasSession } from "../../../lib/auth";

export const runtime = "nodejs";

function slugify(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "kategori";
}

export async function POST(request: Request) {
  const { cookies } = await import("next/headers");
  if (!(await hasSession(await cookies()))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { name?: unknown };
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 1 || name.length > 40) return NextResponse.json({ error: "Kategorinamnet ska vara 1–40 tecken" }, { status: 400 });
  try {
    const db = await ensureDatabaseReady();
    const id = `custom-${randomUUID()}`;
    const row = (await db.insert(categories).values({ id, name, slug: `${slugify(name)}-${id.slice(-8)}` }).returning())[0];
    return NextResponse.json({ category: row }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Kategorin kunde inte skapas" }, { status: 503 });
  }
}
