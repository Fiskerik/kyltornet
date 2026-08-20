import { confidenceForKeywordMatch, resolveSearchKeywords, type NormalizedDocument, type NormalizedRecord, type SearchKeywordInput } from "@kyltornet/core";
import { load } from "cheerio";

type FetchLike = typeof fetch;
type JsonObject = Record<string, unknown>;

export const ESKILSTUNA_FORM_URL =
  "https://www.eskilstuna.se/kommun-och-politik/ta-del-av-beslut/diarium/sok-i-kommunens-diarium";
export const ESKILSTUNA_API_URL = "https://lexproxy.eskilstuna.se/publish/Publish/search";
export const ESKILSTUNA_TENANT_GUID = "8dc12250-9b46-4367-b14c-428b8ace3abd";

const MAX_WINDOW_DAYS = 31;
const COVERAGE_WARNING =
  "Eskilstunas publika källa är dokument-sökning i Samhällsbyggnadsnämndens diarium och visar bara den senaste tiden (ungefär en till två månader). Ärendesökningen är för närvarande trasig; äldre eller opublicerade kyltornshandlingar kan därför saknas.";

type EskilstunaDocument = {
  id?: unknown;
  index?: unknown;
  origin?: unknown;
  date?: unknown;
  author?: unknown;
  status?: unknown;
  description?: unknown;
  type?: unknown;
  diary?: unknown;
  owners?: unknown;
  file?: unknown;
  createdSign?: unknown;
  modifiedSign?: unknown;
  finalizedSign?: unknown;
  secrecy?: unknown;
  infoType?: unknown;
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

function dateText(value: unknown): string | null {
  const object = asObject(value);
  return text(object?.date) ?? text(value);
}

function dateWindows(from: string, to: string): Array<{ from: string; to: string }> {
  const result: Array<{ from: string; to: string }> = [];
  let cursor = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (cursor <= end) {
    const windowEnd = new Date(cursor);
    windowEnd.setUTCDate(windowEnd.getUTCDate() + MAX_WINDOW_DAYS - 1);
    if (windowEnd > end) windowEnd.setTime(end.getTime());
    result.push({ from: cursor.toISOString().slice(0, 10), to: windowEnd.toISOString().slice(0, 10) });
    cursor = new Date(windowEnd);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}

function clampFromDate(from: string, to: string): string {
  const requested = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  const earliest = new Date(end);
  earliest.setUTCDate(earliest.getUTCDate() - 62);
  return requested < earliest ? earliest.toISOString().slice(0, 10) : from;
}

function publicDocumentUrl(formUrl: string, id: string): string {
  const url = new URL(formUrl);
  url.searchParams.set("id", id.replace(/[{}]/g, ""));
  url.searchParams.set("type", "document");
  return url.toString();
}

function apiDocumentUrl(id: string, apiBaseUrl: string): string {
  const url = new URL("document", `${apiBaseUrl.replace(/\/search\/?$/, "").replace(/\/$/, "")}/`);
  url.searchParams.set("id", id);
  url.searchParams.set("tenantGuid", ESKILSTUNA_TENANT_GUID);
  return url.toString();
}

async function responseJson(fetchFn: FetchLike, url: string): Promise<unknown> {
  const response = await fetchFn(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(60_000),
    cache: "no-store"
  });
  if (!response.ok) throw new Error(`Eskilstunas diarium svarade ${response.status}`);
  return response.json();
}

function decodeHtml(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&#x2F;|&#47;/g, "/");
}

function balancedJsonObject(source: string, start: number): unknown | null {
  if (source[start] !== "{") return null;
  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (let index = start; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') quoted = false;
      continue;
    }
    if (character === '"') {
      quoted = true;
      continue;
    }
    if (character === "{") depth += 1;
    else if (character === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(source.slice(start, index + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function findSbynToken(value: unknown): string | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const token = findSbynToken(item);
      if (token) return token;
    }
    return null;
  }
  const object = asObject(value);
  if (!object) return null;
  const description = text(object.description);
  const id = text(object.id);
  if (id && (description?.toUpperCase() === "SBYN" || /Samhäll.*bygg.*nämnd/i.test(text(object.name) ?? ""))) return id;
  for (const child of Object.values(object)) {
    const token = findSbynToken(child);
    if (token) return token;
  }
  return null;
}

function embeddedSubjectToken(html: string): string | null {
  const source = decodeHtml(html);
  const marker = source.search(/subjectAreas|subject-areas/i);
  if (marker >= 0) {
    const stateMarker = source.lastIndexOf("registerInitialState", marker);
    const start = source.indexOf("{", stateMarker >= 0 ? stateMarker : marker);
    const parsed = balancedJsonObject(source, start);
    const token = findSbynToken(parsed);
    if (token) return token;
  }
  const patterns = [
    /["']id["']\s*:\s*["'](\{[^"'<>]+\})["']\s*,\s*["']description["']\s*:\s*["']SBYN["']/i,
    /["']description["']\s*:\s*["']SBYN["'][\s\S]{0,500}?["']id["']\s*:\s*["'](\{[^"'<>]+\})["']/i
  ];
  for (const pattern of patterns) {
    const match = source.match(pattern);
    if (match?.[1]) return match[1];
  }
  return null;
}

async function loadSubjectToken(fetchFn: FetchLike, formUrl: string): Promise<string> {
  const response = await fetchFn(formUrl, { headers: { Accept: "text/html" }, signal: AbortSignal.timeout(60_000), cache: "no-store" });
  if (!response.ok) throw new Error(`Eskilstunas diariumformulär svarade ${response.status}`);
  const html = await response.text();
  const $ = load(html);
  let subjectToken: string | null = null;
  $("select[name='subject-areas'] option").each((_, element) => {
    const option = $(element);
    const description = option.attr("data-description") ?? "";
    const value = option.attr("value")?.trim();
    const label = option.text().replace(/\s+/g, " ").trim();
    if (!subjectToken && value && (/^SBYN$/i.test(description) || /Samhäll.*bygg.*nämnd/i.test(label))) subjectToken = value;
  });
  subjectToken ??= embeddedSubjectToken(html);
  if (!subjectToken) throw new Error("Eskilstunas diarium saknar aktuellt SBYN-token i formuläret");
  return subjectToken;
}

function caseNumber(value: EskilstunaDocument): string | null {
  const owner = asArray<JsonObject>(value.owners).find((candidate) => text(candidate.type)?.toLowerCase() === "case");
  return text(owner?.name);
}

function diaryName(value: EskilstunaDocument): string | null {
  return text(asObject(value.diary)?.name) ?? text(value.diary);
}

function documentType(value: EskilstunaDocument): string | null {
  return text(asObject(value.type)?.name) ?? text(value.type);
}

function normalizedDocument(formUrl: string, value: EskilstunaDocument): NormalizedDocument | null {
  const id = text(value.id);
  if (!id) return null;
  return {
    externalId: id,
    type: documentType(value) ?? "Diariehandling",
    subtitle: caseNumber(value) ?? diaryName(value),
    status: text(value.status) ?? (value.secrecy ? "Sekretessmarkerad" : "Publicerad metadata"),
    statusDate: dateText(value.finalizedSign) ?? text(value.date),
    requestUrl: publicDocumentUrl(formUrl, id)
  };
}

function normalizedRecord(formUrl: string, apiBaseUrl: string, value: EskilstunaDocument, runId: string, matchedTerms: string[], matchedKeywordIds: string[]): NormalizedRecord | null {
  const id = text(value.id);
  const title = text(value.description);
  if (!id || !title) return null;
  const document = normalizedDocument(formUrl, value);
  const diaryNumber = caseNumber(value);
  const sourceUrl = publicDocumentUrl(formUrl, id);
  return {
    externalId: `document:${id}`,
    municipalityId: "eskilstuna",
    diaryNumber,
    title,
    status: text(value.status),
    registeredDate: dateText(value.finalizedSign) ?? dateText(value.modifiedSign) ?? dateText(value.createdSign) ?? text(value.date),
    classificationCode: diaryName(value) ?? "SBYN",
    sourceUrl,
    confidence: confidenceForKeywordMatch(title, null, matchedKeywordIds),
    rawMetadata: {
      opaqueDocumentId: id,
      index: text(value.index),
      diaryName: diaryName(value),
      diaryNumber,
      subjectArea: "SBYN",
      status: text(value.status),
      access: text(value.secrecy),
      author: text(value.author),
      file: value.file ?? null,
      apiDocumentUrl: apiDocumentUrl(id, apiBaseUrl),
      coverageWarning: COVERAGE_WARNING,
      matchedTerms,
      runId
    },
    documents: document ? [document] : [],
    matchedKeywordIds
  };
}

async function searchDocuments(
  fetchFn: FetchLike,
  apiBaseUrl: string,
  subjectToken: string,
  term: string,
  from: string,
  to: string
): Promise<EskilstunaDocument[]> {
  const url = new URL(apiBaseUrl);
  url.searchParams.set("tenantGuid", ESKILSTUNA_TENANT_GUID);
  url.searchParams.set("infoTypes", "document");
  url.searchParams.set("subjects", subjectToken);
  url.searchParams.set("fromDate", from);
  url.searchParams.set("toDate", to);
  url.searchParams.set("searchText", term);
  url.searchParams.set("fetchAmount", "Complete");
  const payload = await responseJson(fetchFn, url.toString());
  return asArray<EskilstunaDocument>(payload);
}

export async function collectEskilstunaRecords(
  formUrl: string,
  input: { from: string; to: string; runId: string; keywords?: SearchKeywordInput[] },
  fetchFn: FetchLike = fetch,
  apiBaseUrl = ESKILSTUNA_API_URL
): Promise<NormalizedRecord[]> {
  const subjectToken = await loadSubjectToken(fetchFn, formUrl);
  const effectiveFrom = clampFromDate(input.from, input.to);
  const rows = new Map<string, EskilstunaDocument>();
  const matchedTerms = new Map<string, string[]>();
  const matchedKeywordIds = new Map<string, string[]>();
  for (const window of dateWindows(effectiveFrom, input.to)) {
    for (const keyword of resolveSearchKeywords(input.keywords)) {
      for (const term of keyword.queries) {
        for (const row of await searchDocuments(fetchFn, apiBaseUrl, subjectToken, term, window.from, window.to)) {
          const id = text(row.id);
          if (!id) continue;
          rows.set(id, row);
          matchedTerms.set(id, [...new Set([...(matchedTerms.get(id) ?? []), term])]);
          matchedKeywordIds.set(id, [...new Set([...(matchedKeywordIds.get(id) ?? []), keyword.id])]);
        }
      }
    }
  }

  const details = new Map<string, EskilstunaDocument>();
  const detailFailures = new Set<string>();
  for (const id of rows.keys()) {
    try {
      const value = await responseJson(fetchFn, apiDocumentUrl(id, apiBaseUrl));
      const detail = asObject(value);
      if (detail) details.set(id, detail as EskilstunaDocument);
    } catch {
      detailFailures.add(id);
    }
  }

  const records = new Map<string, NormalizedRecord>();
  for (const [id, row] of rows) {
    const value = { ...row, ...(details.get(id) ?? {}) } as EskilstunaDocument;
    const record = normalizedRecord(formUrl, apiBaseUrl, value, input.runId, matchedTerms.get(id) ?? [], matchedKeywordIds.get(id) ?? []);
    if (record && record.confidence !== "irrelevant") {
      if (detailFailures.has(id)) record.rawMetadata.detailWarning = "Dokumentdetaljen kunde inte hämtas; sökresultatets metadata visas.";
      records.set(record.externalId, record);
    }
  }
  return [...records.values()];
}

export const eskilstunaAdapter = {
  id: "manual-eskilstuna",
  kind: "http-json" as const,
  collect: (input: { from: string; to: string; runId: string; keywords?: SearchKeywordInput[] }) =>
    collectEskilstunaRecords(process.env.ESKILSTUNA_SOURCE_BASE_URL ?? ESKILSTUNA_FORM_URL, input)
};
