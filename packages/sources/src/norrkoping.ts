import { confidenceForKeywordMatch, resolveSearchKeywords, splitByCalendarYear, type NormalizedDocument, type NormalizedRecord, type SearchKeywordInput } from "@kyltornet/core";

type FetchLike = typeof fetch;
type JsonObject = Record<string, unknown>;

const PAGE_SIZE = 100;
const MAX_PAGES_PER_QUERY = 500;
const COVERAGE_WARNING =
  "Norrköpings officiella diarium publicerar inte bygg- och miljökontorets verksamhet. Kyltornsanmälningar kan därför saknas i denna källa och behöver även begäras från rätt verksamhetssystem/registrator.";

type NorrkopingSearchCase = {
  id?: unknown;
  description?: unknown;
  board?: unknown;
  unit?: unknown;
  date?: unknown;
};

type NorrkopingSearchDocument = {
  id?: unknown;
  title?: unknown;
  description?: unknown;
  board?: unknown;
  unit?: unknown;
  date?: unknown;
};

type NorrkopingCaseDetail = NorrkopingSearchCase & {
  officer?: unknown;
  access?: unknown;
  documents?: unknown;
};

type NorrkopingDocumentDetail = NorrkopingSearchDocument & {
  officer?: unknown;
  access?: unknown;
  case?: unknown;
  files?: unknown;
  contacts?: unknown;
};

function text(value: unknown): string | null {
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number") return String(value);
  return null;
}

function asObject(value: unknown): JsonObject | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : null;
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : [];
}

function absoluteUrl(baseUrl: string, path: string): string {
  return new URL(path, `${baseUrl.replace(/\/$/, "")}/`).toString();
}

function publicCaseUrl(baseUrl: string, id: string): string {
  return absoluteUrl(baseUrl, `/cases/${encodeURIComponent(id)}/`);
}

function publicDocumentUrl(baseUrl: string, id: string): string {
  return absoluteUrl(baseUrl, `/documents/${encodeURIComponent(id)}/`);
}

async function jsonRequest(fetchFn: FetchLike, url: string): Promise<unknown> {
  const response = await fetchFn(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(60_000),
    cache: "no-store"
  });
  if (!response.ok) throw new Error(`Norrköpings diarium svarade ${response.status}`);
  return response.json();
}

async function mapWithConcurrency<T, R>(values: T[], concurrency: number, mapper: (value: T) => Promise<R>): Promise<R[]> {
  const result = new Array<R>(values.length);
  let cursor = 0;
  async function worker() {
    while (cursor < values.length) {
      const index = cursor++;
      const value = values[index];
      if (value !== undefined) result[index] = await mapper(value);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, values.length) }, () => worker()));
  return result;
}

function documentFromCaseRow(baseUrl: string, value: JsonObject): NormalizedDocument | null {
  const id = text(value.id);
  if (!id) return null;
  const title = text(value.title) ?? text(value.description);
  return {
    externalId: id,
    type: title ?? "Diariehandling",
    subtitle: text(value.board) ?? text(value.unit),
    status: "Publicerad metadata",
    statusDate: text(value.date),
    requestUrl: publicDocumentUrl(baseUrl, id)
  };
}

function detailDocuments(baseUrl: string, value: NorrkopingCaseDetail): NormalizedDocument[] {
  const rows = asArray<JsonObject>(value.documents);
  const documents = new Map<string, NormalizedDocument>();
  for (const row of rows) {
    const document = documentFromCaseRow(baseUrl, row);
    if (document) documents.set(document.externalId, document);
  }
  return [...documents.values()];
}

function recordFromCase(baseUrl: string, detail: NorrkopingCaseDetail, runId: string, matchedTerms: string[], matchedKeywordIds: string[]): NormalizedRecord | null {
  const externalId = text(detail.id);
  const title = text(detail.description);
  if (!externalId || !title) return null;
  return {
    externalId: `case:${externalId}`,
    municipalityId: "norrkoping",
    diaryNumber: externalId,
    title,
    status: null,
    registeredDate: text(detail.date),
    classificationCode: text(detail.board),
    sourceUrl: publicCaseUrl(baseUrl, externalId),
    confidence: confidenceForKeywordMatch(title, null, matchedKeywordIds),
    rawMetadata: {
      board: text(detail.board),
      unit: text(detail.unit),
      officer: text(detail.officer),
      access: text(detail.access),
      coverageWarning: COVERAGE_WARNING,
      matchedTerms,
      runId
    },
    documents: detailDocuments(baseUrl, detail),
    matchedKeywordIds
  };
}

function recordFromDocument(
  baseUrl: string,
  detail: NorrkopingDocumentDetail,
  runId: string,
  matchedTerms: string[],
  matchedKeywordIds: string[]
): NormalizedRecord | null {
  const documentId = text(detail.id);
  const title = text(detail.title) ?? text(detail.description);
  if (!documentId || !title) return null;
  const caseId = text(detail.case);
  const sourceUrl = caseId ? publicCaseUrl(baseUrl, caseId) : publicDocumentUrl(baseUrl, documentId);
  const document = documentFromCaseRow(baseUrl, {
    id: documentId,
    title,
    board: detail.board,
    unit: detail.unit,
    date: detail.date
  });
  return {
    externalId: caseId ? `case:${caseId}` : `document:${documentId}`,
    municipalityId: "norrkoping",
    diaryNumber: caseId,
    title,
    status: null,
    registeredDate: text(detail.date),
    classificationCode: text(detail.board),
    sourceUrl,
    confidence: confidenceForKeywordMatch(title, null, matchedKeywordIds),
    rawMetadata: {
      board: text(detail.board),
      unit: text(detail.unit),
      officer: text(detail.officer),
      access: text(detail.access),
      documentId,
      documentTitle: title,
      caseId,
      contacts: detail.contacts ?? null,
      files: detail.files ?? null,
      coverageWarning: COVERAGE_WARNING,
      matchedTerms,
      runId
    },
    documents: document ? [document] : [],
    matchedKeywordIds
  };
}

async function searchPage(
  fetchFn: FetchLike,
  baseUrl: string,
  kind: "cases" | "documents",
  term: string,
  from: string,
  to: string,
  offset: number
): Promise<{ rows: Array<NorrkopingSearchCase | NorrkopingSearchDocument>; total: number }> {
  const url = new URL(absoluteUrl(baseUrl, `/api/${kind}/`));
  url.searchParams.set("query", term);
  url.searchParams.set("from", from);
  url.searchParams.set("to", to);
  url.searchParams.set("offset", String(offset));
  url.searchParams.set("limit", String(PAGE_SIZE));
  const payload = asObject(await jsonRequest(fetchFn, url.toString())) ?? {};
  const rows = asArray<NorrkopingSearchCase | NorrkopingSearchDocument>(payload[kind]);
  return { rows, total: Number(payload.total) || 0 };
}

async function collectSearchResults(
  fetchFn: FetchLike,
  baseUrl: string,
  kind: "cases" | "documents",
  term: string,
  from: string,
  to: string
): Promise<Array<NorrkopingSearchCase | NorrkopingSearchDocument>> {
  const rows: Array<NorrkopingSearchCase | NorrkopingSearchDocument> = [];
  for (let page = 0; page < MAX_PAGES_PER_QUERY; page += 1) {
    const response = await searchPage(fetchFn, baseUrl, kind, term, from, to, page * PAGE_SIZE);
    rows.push(...response.rows);
    if (response.rows.length < PAGE_SIZE || (response.total > 0 && rows.length >= response.total)) return rows;
  }
  throw new Error(`Norrköpings diarium överskred den säkra pagineringsgränsen för ${kind}, ${term}, ${from}–${to}`);
}

export async function collectNorrkopingRecords(
  baseUrl: string,
  input: { from: string; to: string; runId: string; keywords?: SearchKeywordInput[] },
  fetchFn: FetchLike = fetch
): Promise<NormalizedRecord[]> {
  const recordTerms = new Map<string, string[]>();
  const recordKeywordIds = new Map<string, string[]>();
  const caseRows = new Map<string, NorrkopingSearchCase>();
  const documentRows = new Map<string, NorrkopingSearchDocument>();

  for (const window of splitByCalendarYear(input.from, input.to)) {
    for (const keyword of resolveSearchKeywords(input.keywords)) {
      for (const term of keyword.queries) {
        for (const row of await collectSearchResults(fetchFn, baseUrl, "cases", term, window.from, window.to)) {
          const id = text(row.id);
          if (!id) continue;
          caseRows.set(id, row);
          recordTerms.set(`case:${id}`, [...new Set([...(recordTerms.get(`case:${id}`) ?? []), term])]);
          recordKeywordIds.set(`case:${id}`, [...new Set([...(recordKeywordIds.get(`case:${id}`) ?? []), keyword.id])]);
        }
        for (const row of await collectSearchResults(fetchFn, baseUrl, "documents", term, window.from, window.to)) {
          const id = text(row.id);
          if (!id) continue;
          documentRows.set(id, row);
          recordTerms.set(`document:${id}`, [...new Set([...(recordTerms.get(`document:${id}`) ?? []), term])]);
          recordKeywordIds.set(`document:${id}`, [...new Set([...(recordKeywordIds.get(`document:${id}`) ?? []), keyword.id])]);
        }
      }
    }
  }

  const records = new Map<string, NormalizedRecord>();
  const caseIds = [...caseRows.keys()];
  const caseDetails = await mapWithConcurrency(caseIds, 4, async (id) => {
    const payload = asObject(await jsonRequest(fetchFn, absoluteUrl(baseUrl, `/api/cases/${encodeURIComponent(id)}/`)));
    return asObject(payload?.case) as NorrkopingCaseDetail | null;
  });
  for (let index = 0; index < caseIds.length; index += 1) {
    const detail = caseDetails[index];
    const id = caseIds[index];
    if (!detail || !id) continue;
    const record = recordFromCase(baseUrl, { ...caseRows.get(id), ...detail }, input.runId, recordTerms.get(`case:${id}`) ?? [], recordKeywordIds.get(`case:${id}`) ?? []);
    if (record && record.confidence !== "irrelevant") records.set(record.externalId, record);
  }

  const documentIds = [...documentRows.keys()];
  const documentDetails = await mapWithConcurrency(documentIds, 4, async (id) => {
    const payload = asObject(await jsonRequest(fetchFn, absoluteUrl(baseUrl, `/api/documents/${encodeURIComponent(id)}/`)));
    return asObject(payload?.document) as NorrkopingDocumentDetail | null;
  });
  for (let index = 0; index < documentIds.length; index += 1) {
    const detail = documentDetails[index];
    const id = documentIds[index];
    if (!detail || !id) continue;
    const document = documentRows.get(id);
    const record = recordFromDocument(baseUrl, { ...document, ...detail }, input.runId, recordTerms.get(`document:${id}`) ?? [], recordKeywordIds.get(`document:${id}`) ?? []);
    if (!record || record.confidence === "irrelevant") continue;
    const existing = records.get(record.externalId);
    if (!existing) {
      records.set(record.externalId, record);
      continue;
    }
    for (const item of record.documents) {
      if (!existing.documents.some((candidate) => candidate.externalId === item.externalId)) existing.documents.push(item);
    }
    const existingTerms = Array.isArray(existing.rawMetadata.matchedTerms) ? existing.rawMetadata.matchedTerms : [];
    existing.rawMetadata.matchedTerms = [...new Set([...existingTerms, ...((record.rawMetadata.matchedTerms as string[] | undefined) ?? [])])];
    existing.matchedKeywordIds = [...new Set([...(existing.matchedKeywordIds ?? []), ...(record.matchedKeywordIds ?? [])])];
  }
  return [...records.values()];
}

export const norrkopingAdapter = {
  id: "manual-norrkoping",
  kind: "http-json" as const,
  collect: (input: { from: string; to: string; runId: string; keywords?: SearchKeywordInput[] }) =>
    collectNorrkopingRecords(process.env.NORRKOPING_SOURCE_BASE_URL ?? "https://diariet.norrkoping.se", input)
};
