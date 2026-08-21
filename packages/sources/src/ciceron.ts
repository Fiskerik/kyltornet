import {
  confidenceForKeywordMatch,
  resolveSearchKeywords,
  type NormalizedDocument,
  type NormalizedRecord,
  type SearchKeywordInput
} from "@kyltornet/core";

type FetchLike = typeof fetch;
type JsonObject = Record<string, unknown>;

type CiceronResultItem = {
  id?: unknown;
  doctype?: unknown;
  type?: unknown;
  title?: unknown;
  contains_files?: unknown;
  diarie?: unknown;
  diary_name?: unknown;
  object_link?: unknown;
};

type CiceronDetail = {
  beskr?: unknown;
  ankomst_dat?: unknown;
  reg_dat?: unknown;
  avsl_dat?: unknown;
  diary_description?: unknown;
  diarie?: unknown;
  dok_id?: unknown;
  arende_id?: unknown;
  status?: unknown;
  direction?: unknown;
  files?: unknown;
};

const PAGE_SIZE = 100;
const MAX_RESULTS = 250;

function text(value: unknown): string | null {
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number") return String(value);
  return null;
}

function object(value: unknown): JsonObject | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : null;
}

function unwrap(value: unknown): unknown {
  const root = object(value);
  if (root?.error) {
    const error = object(root.error);
    throw new Error(text(error?.message) || `Ciceron JSON-RPC-fel ${text(error?.code) ?? "okänt"}`);
  }
  return root?.result ?? value;
}

function parseJsonString(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try { return JSON.parse(value) as unknown; } catch { return value; }
}

function payloadObject(value: unknown): JsonObject | null {
  let current = parseJsonString(value);
  for (let depth = 0; depth < 4; depth += 1) {
    const candidate = object(current);
    if (!candidate) return null;
    if (candidate.results || candidate.value || candidate.hits !== undefined || candidate.type !== undefined) return candidate;
    if (!("result" in candidate)) return candidate;
    current = parseJsonString(candidate.result);
  }
  return object(current);
}

function resultItems(value: unknown): CiceronResultItem[] {
  const payload = payloadObject(value);
  if (!payload) return [];
  for (const key of ["results", "items", "rows", "objects", "cases", "documents"]) {
    if (Array.isArray(payload[key])) return payload[key].filter((item): item is CiceronResultItem => Boolean(item && typeof item === "object"));
  }
  return [];
}

function dateWindows(from: string, to: string): Array<{ from: string; to: string }> {
  const result: Array<{ from: string; to: string }> = [];
  let cursor = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (cursor <= end) {
    const windowEnd = new Date(cursor);
    windowEnd.setUTCDate(windowEnd.getUTCDate() + 30);
    if (windowEnd > end) windowEnd.setTime(end.getTime());
    result.push({ from: cursor.toISOString().slice(0, 10), to: windowEnd.toISOString().slice(0, 10) });
    cursor = new Date(windowEnd);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}

class CiceronClient {
  private sessionId: string | null = null;

  constructor(private readonly baseUrl: string, private readonly fetchFn: FetchLike) {}

  async rpc(method: string, params: JsonObject = {}): Promise<unknown> {
    const body: JsonObject = { jsonrpc: "2.0", method, params };
    if (this.sessionId) body.session_id = this.sessionId;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await this.fetchFn(new URL("json", `${this.baseUrl.replace(/\/$/, "")}/`), {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
        cache: "no-store"
      });
      if (response.ok) {
        const payload = await response.json() as JsonObject;
        this.sessionId = text(payload.session_id) ?? this.sessionId;
        return unwrap(payload);
      }
      const retryable = response.status === 408 || response.status === 429 || response.status >= 500;
      if (!retryable || attempt === 2) throw new Error(`Ciceron-diariet svarade ${response.status}`);
      await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
    }
    throw new Error("Ciceron-diariet kunde inte nås");
  }
}

function publicUrl(baseUrl: string, link: string | null): string {
  if (!link) return `${baseUrl.replace(/\/$/, "")}/#/search`;
  return `${baseUrl.replace(/\/$/, "")}/#/search${link.startsWith("?") ? link : `?${link}`}`;
}

function stableId(item: CiceronResultItem, detail: CiceronDetail): string | null {
  const doctype = Number(item.doctype);
  const detailId = doctype === 4 ? text(detail.dok_id) : text(detail.arende_id);
  return detailId ? `${doctype}:${detailId}` : text(item.object_link) ? `${doctype}:${text(item.object_link)}` : null;
}

function documents(baseUrl: string, item: CiceronResultItem, detail: CiceronDetail): NormalizedDocument[] {
  const result: NormalizedDocument[] = [];
  if (Array.isArray(detail.files)) {
    for (const [index, value] of detail.files.entries()) {
      const file = object(value);
      if (!file) continue;
      const relativeUrl = text(file.url) ?? text(file.link) ?? text(file.href) ?? text(file.path);
      if (!relativeUrl) continue;
      const externalId = text(file.id) ?? text(file.file_id) ?? text(file.name) ?? `file:${index + 1}`;
      result.push({
        externalId,
        type: text(file.type) ?? text(file.content_type) ?? "Publicerad fil",
        subtitle: text(file.name) ?? text(file.description),
        status: "Publicerad",
        statusDate: text(detail.ankomst_dat) ?? text(detail.reg_dat),
        requestUrl: new URL(relativeUrl, `${baseUrl.replace(/\/$/, "")}/`).toString()
      });
    }
  }
  if (Number(item.doctype) !== 4) return result;
  const id = text(detail.dok_id);
  if (!id) return result;
  if (result.some((document) => document.externalId === id)) return result;
  result.push({
    externalId: id,
    type: text(item.type) ?? "Handling",
    subtitle: text(detail.direction),
    status: "Publicerad metadata",
    statusDate: text(detail.ankomst_dat) ?? text(detail.reg_dat),
    requestUrl: publicUrl(baseUrl, text(item.object_link))
  });
  return result;
}

function normalizeRecord(
  baseUrl: string,
  municipalityId: string,
  item: CiceronResultItem,
  detail: CiceronDetail,
  matchedKeywordIds: string[],
  runId: string
): NormalizedRecord {
  const externalId = stableId(item, detail);
  const title = text(detail.beskr) ?? text(item.title);
  if (!externalId || !title) throw new Error("Ciceron-träff saknar stabilt id eller rubrik; körningen publiceras inte partiellt");
  const diaryNumber = text(detail.diarie) ?? text(item.diarie);
  const sourceUrl = publicUrl(baseUrl, text(item.object_link));
  return {
    externalId,
    municipalityId,
    diaryNumber,
    title,
    status: text(detail.status) ?? (text(detail.avsl_dat) ? "Avslutat" : null),
    registeredDate: text(detail.ankomst_dat) ?? text(detail.reg_dat),
    classificationCode: text(item.diary_name),
    sourceUrl,
    confidence: confidenceForKeywordMatch(title, text(item.diary_name), matchedKeywordIds),
    rawMetadata: {
      doctype: Number(item.doctype),
      diaryName: text(item.diary_name),
      diaryDescription: text(detail.diary_description),
      direction: text(detail.direction),
      closedDate: text(detail.avsl_dat),
      containsFiles: Boolean(item.contains_files),
      files: Array.isArray(detail.files) ? detail.files : [],
      coverageWarning: "Webbdiariet visar endast offentlig metadata och kan begränsa sökresultatet. Publicerade fillänkar sparas när de exponeras av protokollet; övriga handlingar måste begäras från kommunen. En maxad dagsökning avbryts för att undvika partiell publicering.",
      runId
    },
    documents: documents(baseUrl, item, detail),
    matchedKeywordIds
  };
}

async function mapConcurrency<T, R>(items: T[], concurrency: number, mapper: (item: T) => Promise<R>): Promise<R[]> {
  const result: R[] = [];
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const item = items[cursor++];
      if (item !== undefined) result.push(await mapper(item));
    }
  }));
  return result;
}

async function searchWindow(
  client: CiceronClient,
  searchId: string,
  term: string,
  from: string,
  to: string
): Promise<Array<{ item: CiceronResultItem; searchId: string }>> {
  const search = payloadObject(await client.rpc("CiceronsokServer:Search", {
    search_id: searchId,
    doctype: 6,
    text: term,
    param: JSON.stringify({ from_date: from, to_date: to, hasFiles: false })
  }));
  const summary = payloadObject(search);
  const hits = Number(summary?.hits ?? 0);
  if (!Number.isFinite(hits) || hits < 0) throw new Error("Ciceron-diariet returnerade ett ogiltigt träffantal");
  if (hits >= MAX_RESULTS) {
    if (from === to) throw new Error(`Ciceron-diariet maxade ${MAX_RESULTS} träffar för ${from}; körningen publiceras inte partiellt`);
    const start = new Date(`${from}T00:00:00Z`);
    const end = new Date(`${to}T00:00:00Z`);
    const middle = new Date((start.valueOf() + end.valueOf()) / 2);
    const leftTo = middle.toISOString().slice(0, 10);
    const rightFromDate = new Date(`${leftTo}T00:00:00Z`);
    rightFromDate.setUTCDate(rightFromDate.getUTCDate() + 1);
    const rightFrom = rightFromDate.toISOString().slice(0, 10);
    return [
      ...await searchWindow(client, `${searchId}-a`, term, from, leftTo),
      ...await searchWindow(client, `${searchId}-b`, term, rightFrom, to)
    ];
  }
  const rows: CiceronResultItem[] = [];
  for (let offset = 0; offset < hits; offset += PAGE_SIZE) {
    const response = payloadObject(await client.rpc("CiceronsokServer:ReadItems", {
      search_id: searchId,
      offset,
      limit: Math.min(PAGE_SIZE, hits - offset)
    }));
    const page = resultItems(response);
    rows.push(...page);
  }
  if (rows.length !== hits) throw new Error(`Ciceron-diariet uppgav ${hits} träffar men returnerade ${rows.length}`);
  return rows.map((item) => ({ item, searchId }));
}

export async function collectCiceronRecords(
  baseUrl: string,
  municipalityId: "boras" | "halmstad",
  input: { from: string; to: string; runId: string; keywords?: SearchKeywordInput[] },
  fetchFn: FetchLike = fetch
): Promise<NormalizedRecord[]> {
  const client = new CiceronClient(baseUrl, fetchFn);
  await client.rpc("CiceronsokServer:Test");
  const matches = new Map<string, { item: CiceronResultItem; ids: Set<string>; searchId: string }>();
  let sequence = 0;
  for (const window of dateWindows(input.from, input.to)) {
    for (const keyword of resolveSearchKeywords(input.keywords)) {
      for (const term of keyword.queries) {
        const searchId = `kyltornet-${input.runId}-${sequence++}`;
        for (const result of await searchWindow(client, searchId, term, window.from, window.to)) {
          const { item } = result;
          const key = text(item.object_link)
            ? `${Number(item.doctype)}:${text(item.object_link)}`
            : `${result.searchId}:${Number(item.doctype)}:${text(item.id) ?? ""}`;
          const current = matches.get(key) ?? { item, ids: new Set<string>(), searchId: result.searchId };
          current.ids.add(keyword.id);
          matches.set(key, current);
        }
      }
    }
  }
  const normalized = await mapConcurrency([...matches.values()], 4, async ({ item, ids, searchId }) => {
    const itemId = text(item.id);
    if (!itemId) throw new Error("Ciceron-träff saknar sessions-id; körningen publiceras inte partiellt");
    const detailResponse = payloadObject(await client.rpc("CiceronsokServer:ReadObjectDetails", { search_id: searchId, id: itemId }));
    const detail = payloadObject(detailResponse?.value) as CiceronDetail | null;
    if (!detail) throw new Error(`Ciceron-träffen ${itemId} saknar detaljdata; körningen publiceras inte partiellt`);
    return normalizeRecord(baseUrl, municipalityId, item, detail, [...ids], input.runId);
  });
  const records = new Map<string, NormalizedRecord>();
  for (const record of normalized) {
    const current = records.get(record.externalId);
    if (!current) {
      records.set(record.externalId, record);
      continue;
    }
    current.matchedKeywordIds = [...new Set([...(current.matchedKeywordIds ?? []), ...(record.matchedKeywordIds ?? [])])];
    current.documents = [...current.documents, ...record.documents.filter((candidate) =>
      !current.documents.some((document) => document.externalId === candidate.externalId))];
  }
  return [...records.values()];
}

export const borasAdapter = {
  id: "manual-boras",
  kind: "http-json" as const,
  collect: (input: { from: string; to: string; runId: string; keywords?: SearchKeywordInput[] }) =>
    collectCiceronRecords(process.env.BORAS_SOURCE_BASE_URL ?? "https://diarier.boras.se", "boras", input)
};

export const halmstadAdapter = {
  id: "manual-halmstad",
  kind: "http-json" as const,
  collect: (input: { from: string; to: string; runId: string; keywords?: SearchKeywordInput[] }) =>
    collectCiceronRecords(process.env.HALMSTAD_SOURCE_BASE_URL ?? "https://diarium.halmstad.se", "halmstad", input)
};
