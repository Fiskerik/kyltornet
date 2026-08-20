import { STOCKHOLM_COUNTY_MUNICIPALITIES, STOCKHOLM_MUNICIPALITY_ID } from "@kyltornet/core";
import { eq } from "drizzle-orm";
import { createDb, type Database } from "./client";
import { appSettings, municipalities, sources, watches } from "./schema";

export async function seedDatabase(db: Database = createDb()) {
  await db.insert(municipalities).values(STOCKHOLM_COUNTY_MUNICIPALITIES).onConflictDoNothing();
  await db.insert(appSettings).values({ id: 1 }).onConflictDoNothing();
  const sourceRows = STOCKHOLM_COUNTY_MUNICIPALITIES.map((municipality) => {
    const isStockholm = municipality.id === STOCKHOLM_MUNICIPALITY_ID;
    const sourceId = isStockholm ? "stockholm-webbdiarium" : `manual-${municipality.id}`;
    return {
      id: sourceId,
      municipalityId: municipality.id,
      kind: isStockholm ? "http-json" : "unsupported",
      baseUrl: isStockholm ? (process.env.STOCKHOLM_SOURCE_BASE_URL ?? "https://etjanster.stockholm.se/MiljoforvaltningensDiarium") : null,
      enabled: isStockholm
    };
  });
  await db.insert(sources).values(sourceRows).onConflictDoNothing();
  await db.insert(watches).values(sourceRows.map((source) => ({
    id: source.id,
    sourceId: source.id,
    enabled: source.enabled,
    intervalDays: 7
  }))).onConflictDoNothing();
  return db.select().from(municipalities).where(eq(municipalities.id, STOCKHOLM_MUNICIPALITY_ID));
}
