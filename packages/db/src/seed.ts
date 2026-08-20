import { STOCKHOLM_COUNTY_MUNICIPALITIES, STOCKHOLM_MUNICIPALITY_ID } from "@kyltornet/core";
import { eq } from "drizzle-orm";
import { createDb } from "./client";
import { appSettings, municipalities, sources, watches } from "./schema";

export async function seedDatabase() {
  const db = createDb();
  for (const municipality of STOCKHOLM_COUNTY_MUNICIPALITIES) {
    await db.insert(municipalities).values({ id: municipality.id, name: municipality.name }).onConflictDoNothing();
  }
  await db.insert(appSettings).values({ id: 1 }).onConflictDoNothing();
  for (const municipality of STOCKHOLM_COUNTY_MUNICIPALITIES) {
    const isStockholm = municipality.id === STOCKHOLM_MUNICIPALITY_ID;
    const sourceId = isStockholm ? "stockholm-webbdiarium" : `manual-${municipality.id}`;
    await db.insert(sources).values({
      id: sourceId,
      municipalityId: municipality.id,
      kind: isStockholm ? "http-json" : "unsupported",
      baseUrl: isStockholm ? (process.env.STOCKHOLM_SOURCE_BASE_URL ?? "https://etjanster.stockholm.se/MiljoforvaltningensDiarium") : null,
      enabled: isStockholm
    }).onConflictDoNothing();
    await db.insert(watches).values({
      id: sourceId,
      sourceId,
      enabled: isStockholm,
      intervalDays: 7
    }).onConflictDoNothing();
  }
  return db.select().from(municipalities).where(eq(municipalities.id, STOCKHOLM_MUNICIPALITY_ID));
}
