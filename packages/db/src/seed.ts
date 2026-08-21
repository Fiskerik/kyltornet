import { DEFAULT_CATEGORIES, MONITORED_MUNICIPALITIES } from "@kyltornet/core";
import { eq, sql } from "drizzle-orm";
import { createDb, type Database } from "./client";
import { appSettings, categories, municipalities, searchKeywords, sources, watches } from "./schema";

const DEFAULT_SEARCH_KEYWORDS = [{ keyword: "kyltorn", normalizedKeyword: "kyltorn" }];

export async function seedDatabase(db: Database = createDb()) {
  await db.insert(municipalities).values(MONITORED_MUNICIPALITIES).onConflictDoUpdate({
    target: municipalities.id,
    set: { county: sql`excluded.county`, name: sql`excluded.name` }
  });
  await db.insert(appSettings).values({ id: 1 }).onConflictDoNothing();
  await db.insert(searchKeywords).values(DEFAULT_SEARCH_KEYWORDS.map((item) => ({ ...item, enabled: true }))).onConflictDoUpdate({
    target: searchKeywords.normalizedKeyword,
    set: { keyword: sql`excluded.keyword`, enabled: true, updatedAt: new Date() }
  });
  await db.insert(categories).values(DEFAULT_CATEGORIES.map((category) => ({ ...category }))).onConflictDoNothing();
  const sourceRows = MONITORED_MUNICIPALITIES.map((municipality) => {
    const supported = {
      stockholm: { id: "stockholm-webbdiarium", kind: "http-json", baseUrl: process.env.STOCKHOLM_SOURCE_BASE_URL ?? "https://etjanster.stockholm.se/MiljoforvaltningensDiarium" },
      eskilstuna: { id: "manual-eskilstuna", kind: "http-json", baseUrl: process.env.ESKILSTUNA_SOURCE_BASE_URL ?? "https://www.eskilstuna.se/kommun-och-politik/ta-del-av-beslut/diarium/sok-i-kommunens-diarium" },
      huddinge: { id: "manual-huddinge", kind: "html", baseUrl: process.env.HUDDINGE_SOURCE_BASE_URL ?? "https://externtdiarium.huddinge.se" },
      norrkoping: { id: "manual-norrkoping", kind: "http-json", baseUrl: process.env.NORRKOPING_SOURCE_BASE_URL ?? "https://diariet.norrkoping.se" },
      solna: { id: "manual-solna", kind: "http-json", baseUrl: process.env.SOLNA_SOURCE_BASE_URL ?? "https://lexapi.solna.se/Lex2PublishWasm" },
      sodertalje: { id: "manual-sodertalje", kind: "http-json", baseUrl: process.env.SODERTALJE_SOURCE_BASE_URL ?? "https://diariet.sodertalje.se" },
      varmdo: { id: "manual-varmdo", kind: "html", baseUrl: process.env.VARMDO_SOURCE_BASE_URL ?? "https://varmdo.pj.360online.com" },
      vasteras: { id: "manual-vasteras", kind: "http-json", baseUrl: process.env.VASTERAS_SOURCE_BASE_URL ?? "https://e-diariet.vasteras.se" },
      boras: { id: "manual-boras", kind: "http-json", baseUrl: process.env.BORAS_SOURCE_BASE_URL ?? "https://diarier.boras.se" },
      halmstad: { id: "manual-halmstad", kind: "http-json", baseUrl: process.env.HALMSTAD_SOURCE_BASE_URL ?? "https://diarium.halmstad.se" }
    }[municipality.id];
    const unsupportedBaseUrl = {
      gavle: "https://webbdiariet.gavle.se/",
      lulea: "https://evolutioninternet.lulea.se/SearchCase.aspx",
      umea: "https://umea.opengov.360online.com/",
      "region-gavleborg": "https://www.regiongavleborg.se/politik/allmanna-handlingar/webbdiarium/",
      "region-uppsala": "https://regionuppsala.se/politik-och-paverkan/handlingar/diarium/",
      goteborg: "https://goteborg.se/wps/portal?uri=gbglnk%3Agbg.page.8cffa423-ba53-4ae0-af95-44c254fcb7df",
      molndal: "https://www.molndal.se/kommun-och-politik/insyn-och-paverkan/diarium",
      staffanstorp: "https://staffanstorp.se/kommun-och-politik/diarium-och-arkiv/webbdiarium/",
      forshaga: "https://www.forshaga.se/kommunochpolitik/diariumarkivochsekretess/webbdiarium.4.3300aa9d1919743136a4dd80.html",
      sunne: "https://www.sunne.se/kommun/kommun-och-politik/diarium-arkiv-och-sekretess/hur-kan-du-anvanda-diariet/",
      malmo: "https://malmo.se/Om-Malmo-stad/Arenden-och-handlingar.html",
      linkoping: "https://www.linkoping.se/kommun-och-politik/kommunens-organisation/kommunfullmaktige",
      orebro: "https://www.orebro.se/kommun-och-politik/diarium-och-allmanna-handlingar.html",
      helsingborg: "https://helsingborg.se/kommun-och-politik/insyn-och-dialog/diarium/",
      jonkoping: "https://www.jonkoping.se/kommun--politik/arkiv-och-allmanna-handlingar/allmanna-offentliga-handlingar",
      lansstyrelserna: "https://diarium.lansstyrelsen.se/"
    }[municipality.id];
    const sourceId = supported?.id ?? `manual-${municipality.id}`;
    return {
      id: sourceId,
      municipalityId: municipality.id,
      kind: supported?.kind ?? "unsupported",
      baseUrl: supported?.baseUrl ?? unsupportedBaseUrl ?? null,
      enabled: Boolean(supported)
    };
  });
  await db.insert(sources).values(sourceRows).onConflictDoNothing();
  for (const source of sourceRows.filter((row) => row.kind === "unsupported" && row.baseUrl)) {
    await db.update(sources).set({ baseUrl: source.baseUrl }).where(sql`${sources.id} = ${source.id} AND ${sources.kind} = 'unsupported' AND ${sources.baseUrl} IS NULL`);
  }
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
  await db.execute(sql`INSERT INTO record_keywords (record_id, keyword_id)
    SELECT records.id, search_keywords.id
    FROM records CROSS JOIN search_keywords
    WHERE search_keywords.normalized_keyword = 'kyltorn'
    ON CONFLICT DO NOTHING`);
  await db.execute(sql`INSERT INTO record_categories (record_id, category_id) SELECT id, 'kyltorn' FROM records ON CONFLICT DO NOTHING`);
  await db.execute(sql`INSERT INTO record_categories (record_id, category_id) SELECT id, 'anmalan' FROM records WHERE lower(title) LIKE '%anmäl%' ON CONFLICT DO NOTHING`);
  await db.execute(sql`INSERT INTO record_categories (record_id, category_id) SELECT id, 'sanktionsavgift' FROM records WHERE lower(title) LIKE '%sanktionsavgift%' ON CONFLICT DO NOTHING`);
  await db.execute(sql`INSERT INTO record_categories (record_id, category_id) SELECT id, 'handling' FROM records WHERE lower(title) ~ '(handling|skrivelse|rapport|beslut)' ON CONFLICT DO NOTHING`);
  return db.select().from(municipalities).where(eq(municipalities.id, "stockholm"));
}
