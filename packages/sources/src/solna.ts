import { confidenceForKeywordMatch, resolveSearchKeywords, type NormalizedDocument, type NormalizedRecord, type SearchKeywordInput } from "@kyltornet/core";

type FetchLike = typeof fetch;
type JsonObject = Record<string, unknown>;
const TENANT_ID = "A66ABCBA-233E-4461-B99F-A5DD09852CB1";

function valueText(value: unknown): string | null {
  if (typeof value === "string") return value.trim() || null;
  if (value && typeof value === "object") {
    const object = value as JsonObject;
    return valueText(object.name) ?? valueText(object.description) ?? valueText(object.value);
  }
  return value === null || value === undefined ? null : String(value);
}

function windows(from: string, to: string) {
  const output: Array<{ from: string; to: string }> = [];
  let cursor = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (cursor <= end) {
    const windowEnd = new Date(cursor);
    windowEnd.setUTCMonth(windowEnd.getUTCMonth() + 3);
    windowEnd.setUTCDate(windowEnd.getUTCDate() - 1);
    if (windowEnd > end) windowEnd.setTime(end.getTime());
    output.push({ from: cursor.toISOString().slice(0, 10), to: windowEnd.toISOString().slice(0, 10) });
    cursor = new Date(windowEnd);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return output;
}

async function jsonRequest(fetchFn: FetchLike, url: string, init?: RequestInit) {
  const response = await fetchFn(url, { ...init, headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers }, signal: AbortSignal.timeout(60_000), cache: "no-store" });
  if (!response.ok) throw new Error(`Solna webbdiarium svarade ${response.status}`);
  return response.json() as Promise<unknown>;
}

function documentRecord(item: JsonObject, detail: JsonObject, sourceUrl: string, runId: string, matchedKeywordIds: string[]): NormalizedRecord | null {
  const uniqueId = valueText(item.uniqueId);
  const title = valueText(item.description) ?? valueText(detail.description);
  if (!uniqueId || !title) return null;
  const owners = (Array.isArray(detail.owners) ? detail.owners : Array.isArray(item.owners) ? item.owners : []) as JsonObject[];
  const caseOwner = owners.find((owner) => valueText(owner.type)?.toLowerCase() === "case");
  const documentType = valueText((detail.type as JsonObject | undefined)?.name) ?? valueText((item.type as JsonObject | undefined)?.name) ?? "Diariehandling";
  const document: NormalizedDocument = { externalId: uniqueId, type: documentType, subtitle: title, status: "Publicerad metadata", statusDate: valueText(detail.date) ?? valueText((item.finalizedSign as JsonObject | undefined)?.date), requestUrl: sourceUrl };
  return {
    externalId: `document:${uniqueId}`,
    municipalityId: "solna",
    diaryNumber: valueText(caseOwner?.name) ?? valueText(detail.diaryNumber),
    title,
    status: valueText(detail.status) ?? valueText(detail.ownStatus),
    registeredDate: valueText(detail.date) ?? valueText((item.finalizedSign as JsonObject | undefined)?.date),
    classificationCode: valueText((detail.diary as JsonObject | undefined)?.name) ?? "MHN",
    sourceUrl,
    confidence: confidenceForKeywordMatch(title, null, matchedKeywordIds),
    rawMetadata: { solnaUniqueId: uniqueId, documentType, owners: owners.map((owner) => ({ type: valueText(owner.type), name: valueText(owner.name) })), registratorEmail: valueText(item.emailDiary) ?? "miljohalsoskyddsnamnden@solna.se", runId },
    documents: [document],
    matchedKeywordIds
  };
}

function caseRecord(item: JsonObject, detail: JsonObject, sourceUrl: string, runId: string, matchedKeywordIds: string[]): NormalizedRecord | null {
  const uniqueId = valueText(item.uniqueId);
  const title = valueText(detail.diaryDescription) ?? valueText(detail.description) ?? valueText(item.title) ?? valueText(item.description);
  if (!uniqueId || !title) return null;
  const linked = (Array.isArray(detail.documents) ? detail.documents : []) as JsonObject[];
  const documents: NormalizedDocument[] = linked.flatMap((document) => {
    const externalId = valueText(document.uniqueId) ?? valueText(document.id);
    if (!externalId) return [];
    return [{ externalId, type: valueText((document.type as JsonObject | undefined)?.name) ?? "Diariehandling", subtitle: valueText(document.description), status: null, statusDate: valueText(document.date), requestUrl: sourceUrl }];
  });
  return {
    externalId: `case:${uniqueId}`,
    municipalityId: "solna",
    diaryNumber: valueText(detail.diaryNumber) ?? valueText(item.id),
    title,
    status: valueText(detail.status) ?? valueText(detail.ownStatus),
    registeredDate: valueText(detail.createdDate) ?? valueText((item.modifiedSign as JsonObject | undefined)?.date),
    classificationCode: valueText((detail.diary as JsonObject | undefined)?.name) ?? "MHN",
    sourceUrl,
    confidence: confidenceForKeywordMatch(title, null, matchedKeywordIds),
    rawMetadata: { solnaUniqueId: uniqueId, ownStatus: valueText(detail.ownStatus), registratorEmail: "miljohalsoskyddsnamnden@solna.se", runId },
    documents,
    matchedKeywordIds
  };
}

function mergeRecord(records: Map<string, NormalizedRecord>, record: NormalizedRecord): void {
  const existing = records.get(record.externalId);
  if (!existing) {
    records.set(record.externalId, record);
    return;
  }
  existing.matchedKeywordIds = [...new Set([...(existing.matchedKeywordIds ?? []), ...(record.matchedKeywordIds ?? [])])];
  for (const document of record.documents) {
    if (!existing.documents.some((candidate) => candidate.externalId === document.externalId)) existing.documents.push(document);
  }
}

export async function collectSolnaRecords(baseUrl: string, input: { from: string; to: string; runId: string; keywords?: SearchKeywordInput[] }, fetchFn: FetchLike = fetch): Promise<NormalizedRecord[]> {
  const publishBase = `${baseUrl.replace(/\/$/, "")}/publish/`;
  const subjectAreas = await jsonRequest(fetchFn, `${publishBase}getsubjectareas/${TENANT_ID}`) as JsonObject[];
  const subject = subjectAreas.find((area) => Number(area.id) === 7 || /miljö- och hälsoskydd/i.test(valueText(area.name) ?? ""));
  const subjectUniqueId = valueText(subject?.uniqueId);
  if (!subjectUniqueId) throw new Error("Solnas miljö- och hälsoskyddsdiarium kunde inte identifieras");
  const sourceUrl = "https://www.solna.se/om-solna-stad/arenden-beslut-och-protokoll/sok-i-diariet";
  const records = new Map<string, NormalizedRecord>();
  for (const window of windows(input.from, input.to)) {
    for (const keyword of resolveSearchKeywords(input.keywords)) {
      for (const term of keyword.queries) {
      const result = await jsonRequest(fetchFn, `${publishBase}search/${TENANT_ID}`, { method: "POST", body: JSON.stringify({ infoTypes: { document: true, case: true, meeting: false }, subjects: [subjectUniqueId], fromDate: `${window.from}T00:00:00Z`, toDate: `${window.to}T23:59:59Z`, searchText: term, maxResultRows: 300 }) }) as { documents?: JsonObject[]; cases?: JsonObject[] };
      for (const item of result.cases ?? []) {
        const uniqueId = valueText(item.uniqueId);
        if (!uniqueId) continue;
        const detail = await jsonRequest(fetchFn, `${publishBase}getcase/${TENANT_ID}`, { method: "POST", body: JSON.stringify({ uniqueId, fetchAmount: "all", includeParameter: true }) }) as JsonObject;
        const record = caseRecord(item, detail, sourceUrl, input.runId, [keyword.id]);
        if (record && record.confidence !== "irrelevant") mergeRecord(records, record);
      }
      for (const item of result.documents ?? []) {
        const uniqueId = valueText(item.uniqueId);
        if (!uniqueId) continue;
        const detail = await jsonRequest(fetchFn, `${publishBase}getdocument/${TENANT_ID}`, { method: "POST", body: JSON.stringify({ uniqueId, fetchAmount: "all", includeFile: false, includeMinis: true, includePdf: false, includePdfA: false, includeParameter: true }) }) as JsonObject;
        const record = documentRecord(item, detail, sourceUrl, input.runId, [keyword.id]);
        if (record && record.confidence !== "irrelevant") mergeRecord(records, record);
      }
      }
    }
  }
  return [...records.values()];
}

export const solnaAdapter = {
  id: "manual-solna",
  kind: "http-json" as const,
  collect: (input: { from: string; to: string; runId: string; keywords?: SearchKeywordInput[] }) => collectSolnaRecords(process.env.SOLNA_SOURCE_BASE_URL ?? "https://lexapi.solna.se/Lex2PublishWasm", input)
};
