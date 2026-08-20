import { DEFAULT_CATEGORIES, STOCKHOLM_COUNTY_MUNICIPALITIES } from "@kyltornet/core";
import { eq, sql } from "drizzle-orm";
import { createDb, type Database } from "./client";
import { appSettings, categories, municipalities, sources, watches } from "./schema";

export async function seedDatabase(db: Database = createDb()) {
  await db.insert(municipalities).values(STOCKHOLM_COUNTY_MUNICIPALITIES).onConflictDoNothing();
  await db.insert(appSettings).values({ id: 1 }).onConflictDoNothing();
  await db.insert(categories).values(DEFAULT_CATEGORIES.map((category) => ({ ...category }))).onConflictDoNothing();
  const sourceRows = STOCKHOLM_COUNTY_MUNICIPALITIES.map((municipality) => {
    const supported = {
      stockholm: { id: "stockholm-webbdiarium", kind: "http-json", baseUrl: process.env.STOCKHOLM_SOURCE_BASE_URL ?? "https://etjanster.stockholm.se/MiljoforvaltningensDiarium" },
      huddinge: { id: "manual-huddinge", kind: "html", baseUrl: process.env.HUDDINGE_SOURCE_BASE_URL ?? "https://externtdiarium.huddinge.se" },
      solna: { id: "manual-solna", kind: "http-json", baseUrl: process.env.SOLNA_SOURCE_BASE_URL ?? "https://lexapi.solna.se/Lex2PublishWasm" },
      sodertalje: { id: "manual-sodertalje", kind: "http-json", baseUrl: process.env.SODERTALJE_SOURCE_BASE_URL ?? "https://diariet.sodertalje.se" },
      varmdo: { id: "manual-varmdo", kind: "html", baseUrl: process.env.VARMDO_SOURCE_BASE_URL ?? "https://varmdo.pj.360online.com" }
    }[municipality.id];
    const sourceId = supported?.id ?? `manual-${municipality.id}`;
    return {
      id: sourceId,
      municipalityId: municipality.id,
      kind: supported?.kind ?? "unsupported",
      baseUrl: supported?.baseUrl ?? null,
      enabled: Boolean(supported)
    };
  });
  await db.insert(sources).values(sourceRows).onConflictDoNothing();
  for (const source of sourceRows.filter((row) => row.kind !== "unsupported")) {
    const transitioned = await db.update(sources).set({ kind: source.kind, baseUrl: source.baseUrl, enabled: true }).where(sql`${sources.id} = ${source.id} AND ${sources.kind} = 'unsupported'`).returning({ id: sources.id });
    if (transitioned.length) await db.update(watches).set({ enabled: true, updatedAt: new Date() }).where(eq(watches.sourceId, source.id));
  }
  await db.insert(watches).values(sourceRows.map((source) => ({
    id: source.id,
    sourceId: source.id,
    enabled: source.enabled,
    intervalDays: 7
  }))).onConflictDoNothing();
  await db.execute(sql`INSERT INTO record_categories (record_id, category_id) SELECT id, 'kyltorn' FROM records ON CONFLICT DO NOTHING`);
  await db.execute(sql`INSERT INTO record_categories (record_id, category_id) SELECT id, 'anmalan' FROM records WHERE lower(title) LIKE '%anmäl%' ON CONFLICT DO NOTHING`);
  await db.execute(sql`INSERT INTO record_categories (record_id, category_id) SELECT id, 'sanktionsavgift' FROM records WHERE lower(title) LIKE '%sanktionsavgift%' ON CONFLICT DO NOTHING`);
  await db.execute(sql`INSERT INTO record_categories (record_id, category_id) SELECT id, 'handling' FROM records WHERE lower(title) ~ '(handling|skrivelse|rapport|beslut)' ON CONFLICT DO NOTHING`);
  return db.select().from(municipalities).where(eq(municipalities.id, "stockholm"));
}
