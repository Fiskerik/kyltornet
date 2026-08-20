import { confidenceForKeywordMatch, resolveSearchKeywords, type NormalizedDocument, type NormalizedRecord, type SearchKeywordInput } from "@kyltornet/core";
import { load } from "cheerio";

type FetchLike = typeof fetch;

function detailValue($: ReturnType<typeof load>, row: ReturnType<ReturnType<typeof load>>, label: RegExp): string | null {
  let value: string | null = null;
  row.find(".detailsList").each((_, element) => {
    const header = $(element).find(".documentDetailHeader").text().trim();
    if (!value && label.test(header)) value = $(element).find(".documentDetailContent").text().trim() || null;
  });
  return value;
}

export async function collectVarmdoRecords(baseUrl: string, input: { from: string; to: string; runId: string; keywords?: SearchKeywordInput[] }, fetchFn: FetchLike = fetch): Promise<NormalizedRecord[]> {
  const records = new Map<string, NormalizedRecord>();
  for (const keyword of resolveSearchKeywords(input.keywords)) {
    for (const term of keyword.queries) {
    for (let offset = 0; ; offset += 10) {
      const endpoint = new URL("Journal/SearchSimple", `${baseUrl.replace(/\/$/, "")}/`);
      endpoint.searchParams.set("searchstring", term);
      endpoint.searchParams.set("daterange", "custom");
      endpoint.searchParams.set("fromdate", input.from);
      endpoint.searchParams.set("todate", input.to);
      endpoint.searchParams.set("offset", String(offset));
      const response = await fetchFn(endpoint, { headers: { Accept: "text/html" }, signal: AbortSignal.timeout(60_000), cache: "no-store" });
      if (!response.ok) throw new Error(`Värmdö webbdiarium svarade ${response.status}`);
      const $ = load(await response.text());
      const pageRows = $('li[id^="documentrow_"]');
      pageRows.each((_, element) => {
        const row = $(element);
        const match = row.attr("id")?.match(/^documentrow_(\d+)-(\d+)-(\d+)$/);
        const href = row.find('a[href*="SearchRelated"]').first().attr("href");
        if (!match || !href) return;
        const [, year, sequence, documentNumber] = match;
        if (!year || !sequence || !documentNumber) return;
        const externalId = `${year}:${sequence}`;
        const documentExternalId = `${year}:${sequence}:${documentNumber}`;
        const documentDiaryNumber = detailValue($, row, /^Dokumentnummer$/i);
        const title = detailValue($, row, /^Ärende$/i) || row.find(".document-card-title").text().trim();
        if (!title) return;
        const relatedUrl = new URL(href, baseUrl).toString();
        const document: NormalizedDocument = {
          externalId: documentExternalId,
          type: row.find(".document-card-title").text().trim() || "Diariehandling",
          subtitle: documentDiaryNumber,
          status: "Offentlig metadata",
          statusDate: detailValue($, row, /^Diariedatum$/i),
          requestUrl: relatedUrl
        };
        const existing = records.get(externalId);
        if (existing) {
          if (!existing.documents.some((item) => item.externalId === documentExternalId)) existing.documents.push(document);
          existing.matchedKeywordIds = [...new Set([...(existing.matchedKeywordIds ?? []), keyword.id])];
          return;
        }
        records.set(externalId, {
          externalId,
          municipalityId: "varmdo",
          diaryNumber: documentDiaryNumber?.replace(/-\d+$/, "") ?? null,
          title,
          status: null,
          registeredDate: document.statusDate,
          classificationCode: null,
          sourceUrl: relatedUrl,
          confidence: confidenceForKeywordMatch(title, null, [keyword.id]),
          rawMetadata: { caseYear: year, sequenceNumber: sequence, department: detailValue($, row, /^Från$/i), registratorEmail: "varmdo.kommun@varmdo.se", runId: input.runId },
          documents: [document],
          matchedKeywordIds: [keyword.id]
        });
      });
      if (pageRows.length < 10) break;
    }
  }
  }
  return [...records.values()].filter((record) => record.confidence !== "irrelevant");
}

export const varmdoAdapter = {
  id: "manual-varmdo",
  kind: "html" as const,
  collect: (input: { from: string; to: string; runId: string; keywords?: SearchKeywordInput[] }) => collectVarmdoRecords(process.env.VARMDO_SOURCE_BASE_URL ?? "https://varmdo.pj.360online.com", input)
};
