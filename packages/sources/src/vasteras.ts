import {
  confidenceForKeywordMatch,
  resolveSearchKeywords,
  splitByCalendarYear,
  type NormalizedDocument,
  type NormalizedRecord,
  type SearchKeywordInput
} from "@kyltornet/core";

type FetchLike = typeof fetch;
type JsonObject = Record<string, unknown>;

type RpcEnvelope = {
  result?: unknown;
  session_id?: string;
  sessionId?: string;
  error?: { message?: string } | string;
};

type SearchItem = JsonObject;

const DIARY_NAME = "MOKN";
const PAGE_SIZE = 100;
const MAX_RESULTS = 250;
const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

function asText(value: unknown): string | null {
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  if (value && typeof value === "object") {
    const object = value as JsonObject;
    return asText(object.name) ?? asText(object.value) ?? asText(object.text) ?? asText(object.label);
  }
  return null;
}

function decode(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

/** Ciceron has used several nested JSON envelopes over time. Unwrap all of them. */
function unwrap(value: unknown): unknown {
  let current = decode(value);
  for (let index = 0; index < 5; index += 1) {
    if (!current || typeof current !== "object" || Array.isArray(current)) return current;
    const object = current as JsonObject;
    const next = object.value ?? object.data ?? object.result;
    if (next === undefined || next === current) return current;
    current = decode(next);
  }
  return current;
}

function firstText(object: JsonObject, keys: string[]): string | null {
  for (const key of keys) {
    const value = asText(object[key]);
    if (value) return value;
  }
  return null;
}

function absoluteUrl(baseUrl: string, value: string | null): string | null {
  if (!value) return null;
  try {
    return new URL(value, `${baseUrl.replace(/\/$/, "")}/`).toString();
  } catch {
    return null;
  }
}

function queryValue(baseUrl: string, value: string | null, key: string): string | null {
  if (!value) return null;
  try {
    return new URL(value, `${baseUrl.replace(/\/$/, "")}/`).searchParams.get(key);
  } catch {
    return null;
  }
}

async function fetchWithRetry(
  fetchFn: FetchLike,
  endpoint: string,
  init: RequestInit,
  attempts = 3
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetchFn(endpoint, {
        ...init,
        signal: AbortSignal.timeout(60_000)
      });
      if (!RETRYABLE_STATUS.has(response.status) || attempt === attempts - 1) return response;
      const retryAfter = Number(response.headers.get("retry-after"));
      const delay = Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(retryAfter * 1_000, 5_000)
        : 250 * 2 ** attempt;
      await new Promise((resolve) => setTimeout(resolve, delay));
    } catch (error) {
      lastError = error;
      if (attempt === attempts - 1) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Västerås e-diarium kunde inte nås");
}

async function rpc(
  fetchFn: FetchLike,
  endpoint: string,
  method: string,
  params: JsonObject,
  sessionId?: string
): Promise<RpcEnvelope> {
  const response = await fetchWithRetry(fetchFn, endpoint, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json; charset=utf-8"
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      method,
      params,
      ...(sessionId ? { session_id: sessionId } : {})
    }),
    cache: "no-store"
  });
  if (!response.ok) throw new Error(`Västerås e-diarium svarade ${response.status}`);
  const envelope = await response.json() as RpcEnvelope;
  if (envelope.error) {
    const message = typeof envelope.error === "string" ? envelope.error : envelope.error.message;
    throw new Error(message ?? "Västerås JSON-RPC returnerade ett fel");
  }
  return envelope;
}

function resultPayload(envelope: RpcEnvelope): unknown {
  const result = unwrap(envelope.result);
  return result;
}

function sessionFrom(envelope: RpcEnvelope): string | null {
  const direct = envelope.session_id ?? envelope.sessionId;
  if (direct) return direct;
  const result = unwrap(envelope.result);
  if (!result || typeof result !== "object" || Array.isArray(result)) return null;
  const object = result as JsonObject;
  return firstText(object, ["session_id", "sessionId", "session"]);
}

function itemsFrom(value: unknown): SearchItem[] {
  const decoded = unwrap(value);
  if (Array.isArray(decoded)) return decoded.filter((item): item is SearchItem => Boolean(item && typeof item === "object"));
  if (!decoded || typeof decoded !== "object") return [];
  const object = decoded as JsonObject;
  for (const key of ["items", "results", "rows", "objects", "cases", "deeds", "documents", "data"]) {
    if (Array.isArray(object[key])) return itemsFrom(object[key]);
  }
  return [];
}

function hitCount(value: unknown): number | null {
  const decoded = unwrap(value);
  if (typeof decoded === "number") return decoded;
  if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) return null;
  const object = decoded as JsonObject;
  for (const key of ["hits", "total", "total_hits", "totalHits", "count", "result_count", "resultCount", "numberOfResults"]) {
    const number = Number(object[key]);
    if (Number.isFinite(number)) return number;
  }
  return null;
}

function diaryNumber(item: SearchItem, details: JsonObject): string | null {
  return firstText(item, ["diarie", "diary_number", "diaryNumber", "case_number", "caseNumber", "number", "dno"])
    ?? firstText(details, ["diarie", "diary_number", "diaryNumber", "case_number", "caseNumber", "number", "dno"]);
}

function diaryName(item: SearchItem, details: JsonObject = {}): string {
  return firstText(item, ["diary_name", "diaryName", "diary", "registry", "register"])
    ?? firstText(details, ["diary_name", "diaryName", "diary", "registry", "register"])
    ?? DIARY_NAME;
}

function itemId(item: SearchItem, details: JsonObject = {}): string | null {
  return firstText(item, ["id", "object_id", "objectId", "unique_id", "uniqueId", "case_id", "caseId"])
    ?? firstText(details, ["id", "object_id", "objectId", "unique_id", "uniqueId", "case_id", "caseId"]);
}

function documentId(baseUrl: string, item: SearchItem, details: JsonObject = {}): string | null {
  return firstText(details, ["dok_id", "document_id", "documentId", "document_unique_id", "documentUniqueId"])
    ?? firstText(item, ["dok_id", "document_id", "documentId", "document_unique_id", "documentUniqueId"])
    ?? queryValue(baseUrl, firstText(item, ["object_link", "objectLink", "link", "url", "href"]), "d");
}

function documentType(baseUrl: string, item: SearchItem, details: JsonObject = {}): string {
  return firstText(item, ["doctype", "document_type", "documentType", "type"])
    ?? firstText(details, ["doctype", "document_type", "documentType", "type"])
    ?? queryValue(baseUrl, firstText(item, ["object_link", "objectLink", "link", "url", "href"]), "t")
    ?? "4";
}

function stableExternalId(baseUrl: string, item: SearchItem, details: JsonObject = {}): string | null {
  const caseId = diaryNumber(item, details)
    ?? queryValue(baseUrl, firstText(item, ["object_link", "objectLink", "link", "url", "href"]), "r");
  const docId = documentId(baseUrl, item, details);
  if (!caseId || !docId) return null;
  return `${diaryName(item, details)}:${documentType(baseUrl, item, details)}:${caseId}:${docId}`;
}

function candidateKey(baseUrl: string, item: SearchItem): string | null {
  const diary = diaryNumber(item, {});
  const link = firstText(item, ["object_link", "objectLink", "link", "url", "href"]);
  const doc = firstText(item, ["dok_id", "document_id", "documentId"]) ?? queryValue(baseUrl, link, "d");
  if (diary && doc) return `${diary}:${doc}`;
  if (link) return link;
  if (diary) return `${diary}:${firstText(item, ["title", "subject", "description", "name"]) ?? ""}`;
  return null;
}

function isMokn(item: SearchItem): boolean {
  const diary = firstText(item, ["diary_name", "diaryName", "diary", "registry", "register"]);
  return !diary || diary.toUpperCase().includes(DIARY_NAME);
}

function documentCandidates(value: unknown): JsonObject[] {
  const decoded = unwrap(value);
  if (!decoded || typeof decoded !== "object") return [];
  if (Array.isArray(decoded)) return decoded.filter((item): item is JsonObject => Boolean(item && typeof item === "object"));
  const object = decoded as JsonObject;
  for (const key of ["documents", "files", "acts", "deeds", "handlingar", "items"]) {
    const nested = object[key];
    if (Array.isArray(nested)) return documentCandidates(nested);
  }
  return [];
}

function detailDocuments(baseUrl: string, item: SearchItem, details: JsonObject, sourceUrl: string): NormalizedDocument[] {
  const seen = new Set<string>();
  const candidates = documentCandidates(details);
  const fallbackId = documentId(baseUrl, item, details);
  if (!candidates.length && fallbackId) candidates.push({
    id: fallbackId,
    title: firstText(item, ["title", "subject", "description", "name"]) ?? "Diariehandling",
    type: documentType(baseUrl, item, details),
    url: firstText(item, ["object_link", "objectLink", "link", "url", "href"])
  });
  return candidates.flatMap((document) => {
    const id = firstText(document, ["id", "dok_id", "document_id", "documentId", "unique_id", "uniqueId"]);
    if (!id || seen.has(id)) return [];
    seen.add(id);
    const link = absoluteUrl(baseUrl, firstText(document, ["url", "link", "href", "object_link", "download_url", "downloadUrl"]));
    return [{
      externalId: id,
      type: firstText(document, ["title", "name", "type", "document_type", "documentType"]) ?? "Diariehandling",
      subtitle: firstText(document, ["subtitle", "description", "filename", "fileName"]),
      status: firstText(document, ["status", "security", "publicity"]) ?? "Offentlig metadata",
      statusDate: firstText(document, ["date", "status_date", "statusDate", "registered_date", "registeredDate"]),
      requestUrl: link ?? sourceUrl
    } satisfies NormalizedDocument];
  });
}

async function readDetails(
  fetchFn: FetchLike,
  endpoint: string,
  searchId: string,
  id: string,
  sessionId: string
): Promise<JsonObject> {
  const response = await rpc(fetchFn, endpoint, "CiceronsokServer:ReadObjectDetails", {
    search_id: searchId,
    id
  }, sessionId);
  const payload = resultPayload(response);
  return payload && typeof payload === "object" && !Array.isArray(payload) ? payload as JsonObject : {};
}

function splitDateWindow(from: string, to: string): Array<{ from: string; to: string }> {
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  if (Number.isNaN(start.valueOf()) || Number.isNaN(end.valueOf()) || start >= end) return [];
  const midpoint = new Date(start.valueOf() + Math.floor((end.valueOf() - start.valueOf()) / 2));
  const leftEnd = midpoint.toISOString().slice(0, 10);
  const rightStart = new Date(midpoint);
  rightStart.setUTCDate(rightStart.getUTCDate() + 1);
  return [
    { from, to: leftEnd },
    { from: rightStart.toISOString().slice(0, 10), to }
  ];
}

async function searchWindow(
  fetchFn: FetchLike,
  endpoint: string,
  sessionId: string,
  term: string,
  termIndex: number,
  from: string,
  to: string,
  runId: string,
  splitDepth = 0
): Promise<Array<{ item: SearchItem; searchId: string }>> {
  const searchId = `kyltorn-${runId}-${from}-${to}-${termIndex}-${splitDepth}`;
  const search = await rpc(fetchFn, endpoint, "CiceronsokServer:Search", {
    search_id: searchId,
    doctype: 4,
    text: term,
    param: JSON.stringify({
      hasFiles: false,
      from_date: from,
      to_date: to,
      diary: DIARY_NAME
    })
  }, sessionId);
  const payload = resultPayload(search);
  const reported = hitCount(payload);
  if (reported !== null && reported > MAX_RESULTS) {
    const parts = splitDateWindow(from, to);
    if (!parts.length) {
      throw new Error(`Västerås e-diarium gav ${reported} träffar för ${from}; resultatgränsen ${MAX_RESULTS} överskrids`);
    }
    const split = await Promise.all(parts.map((part) => searchWindow(
      fetchFn,
      endpoint,
      sessionId,
      term,
      termIndex,
      part.from,
      part.to,
      runId,
      splitDepth + 1
    )));
    return split.flat();
  }

  const expected = reported === null ? MAX_RESULTS + 1 : reported;
  const output: Array<{ item: SearchItem; searchId: string }> = [];
  for (let offset = 0; offset < expected; offset += PAGE_SIZE) {
    const limit = Math.min(PAGE_SIZE, expected - offset, MAX_RESULTS - offset);
    const page = await rpc(fetchFn, endpoint, "CiceronsokServer:ReadItems", {
      search_id: searchId,
      offset,
      limit
    }, sessionId);
    const items = itemsFrom(resultPayload(page));
    const remaining = reported === null ? items : items.slice(0, Math.max(0, reported - offset));
    for (const item of remaining) output.push({ item, searchId });
    if (items.length < limit) break;
    if (offset + limit >= MAX_RESULTS && (reported === null || output.length < reported)) {
      throw new Error(`Västerås e-diarium nådde resultatgränsen ${MAX_RESULTS} för ${from}–${to}; datumfönstret behöver delas`);
    }
  }
  return output;
}

function normalizedRecord(
  baseUrl: string,
  item: SearchItem,
  details: JsonObject,
  input: { runId: string },
  matchedKeywordIds: string[]
): NormalizedRecord | null {
  const id = itemId(item, details);
  const number = diaryNumber(item, details);
  const title = firstText(item, ["title", "subject", "description", "name"])
    ?? firstText(details, ["title", "subject", "description", "name"]);
  if (!id && !number || !title) return null;
  const externalId = stableExternalId(baseUrl, item, details);
  if (!externalId) return null;
  const sourceUrl = absoluteUrl(baseUrl, firstText(item, ["object_link", "objectLink", "link", "url", "href"]))
    ?? absoluteUrl(baseUrl, firstText(details, ["object_link", "objectLink", "link", "url", "href"]))
    ?? baseUrl;
  const classification = firstText(details, ["classification", "classification_code", "classificationCode", "diary_plan"])
    ?? firstText(item, ["classification", "classification_code", "classificationCode"]);
  return {
    externalId,
    municipalityId: "vasteras",
    diaryNumber: number,
    title,
    status: firstText(item, ["status", "errand_status", "errandStatus"]) ?? firstText(details, ["status", "errand_status", "errandStatus"]),
    registeredDate: firstText(item, ["registered_date", "registeredDate", "date", "created_date", "createdDate"])
      ?? firstText(details, ["registered_date", "registeredDate", "date", "created_date", "createdDate"]),
    classificationCode: classification,
    sourceUrl,
    confidence: confidenceForKeywordMatch(title, classification, matchedKeywordIds),
    rawMetadata: {
      diaryName: diaryName(item, details),
      documentType: documentType(baseUrl, item, details),
      documentId: documentId(baseUrl, item, details),
      objectLink: firstText(item, ["object_link", "objectLink", "link", "url", "href"]),
      handler: firstText(item, ["handler", "responsible", "owner"]) ?? firstText(details, ["handler", "responsible", "owner"]),
      department: firstText(item, ["department", "unit"]) ?? firstText(details, ["department", "unit"]),
      security: firstText(item, ["security", "confidentiality"]) ?? firstText(details, ["security", "confidentiality"]),
      containsFiles: item.contains_files ?? item.containsFiles ?? null,
      details,
      runId: input.runId
    },
    documents: detailDocuments(baseUrl, item, details, sourceUrl),
    matchedKeywordIds
  };
}

export async function collectVasterasRecords(
  baseUrl: string,
  input: { from: string; to: string; runId: string; keywords?: SearchKeywordInput[] },
  fetchFn: FetchLike = fetch
): Promise<NormalizedRecord[]> {
  const endpoint = `${baseUrl.replace(/\/$/, "")}/json`;
  const test = await rpc(fetchFn, endpoint, "CiceronsokServer:Test", {});
  const sessionId = sessionFrom(test);
  if (!sessionId) throw new Error("Västerås e-diarium returnerade ingen session");

  const candidates = new Map<string, { item: SearchItem; searchId: string; keywordIds: Set<string> }>();
  const windows = splitByCalendarYear(input.from, input.to);
  for (const window of windows) {
    for (const [keywordIndex, keyword] of resolveSearchKeywords(input.keywords).entries()) {
      for (const [termIndex, term] of keyword.queries.entries()) {
        for (const result of await searchWindow(fetchFn, endpoint, sessionId, term, keywordIndex * 100 + termIndex, window.from, window.to, input.runId)) {
          if (!isMokn(result.item)) continue;
          const key = candidateKey(baseUrl, result.item);
          if (!key) continue;
          const existing = candidates.get(key);
          if (existing) existing.keywordIds.add(keyword.id);
          else candidates.set(key, { ...result, keywordIds: new Set([keyword.id]) });
        }
      }
    }
  }

  const records: NormalizedRecord[] = [];
  for (const { item, searchId, keywordIds } of candidates.values()) {
    const id = itemId(item);
    if (!id) continue;
    const details = await readDetails(fetchFn, endpoint, searchId, id, sessionId);
    const record = normalizedRecord(baseUrl, item, details, input, [...keywordIds]);
    if (record && record.confidence !== "irrelevant") records.push(record);
  }
  return records;
}

export const vasterasAdapter = {
  id: "manual-vasteras",
  kind: "http-json" as const,
  collect: (input: { from: string; to: string; runId: string; keywords?: SearchKeywordInput[] }) =>
    collectVasterasRecords(
      process.env.VASTERAS_SOURCE_BASE_URL ?? "https://e-diariet.vasteras.se",
      input
    )
};
