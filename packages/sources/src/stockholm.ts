import { confidenceForKeywordMatch, resolveSearchKeywords, splitByCalendarYear, type NormalizedDocument, type NormalizedRecord, STOCKHOLM_MUNICIPALITY_ID, type SearchKeywordInput } from "@kyltornet/core";

type FetchLike = typeof fetch;

type StockholmRow = {
  ErrandId?: string;
  ErrandNumber?: string;
  ErrandTitle?: string;
  RegisterPlanCode?: string;
  RegisterPlanLabel?: string;
  RegisterPlanDesignation?: string;
  ErrandStatus?: string;
  ErrandStartDate?: string;
};

type StockholmAct = {
  id?: number | string;
  type?: string | null;
  subtitle?: string | null;
  status?: string | null;
  date?: string | null;
};

type HeadersWithSetCookie = Headers & { getSetCookie?: () => string[] };

const retryableStatus = new Set([408, 425, 429, 500, 502, 503, 504]);

async function fetchWithRetry(fetchFn: FetchLike, url: string, init: RequestInit, attempts = 3): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetchFn(url, { ...init, signal: AbortSignal.timeout(120_000) });
      if (!retryableStatus.has(response.status) || attempt === attempts - 1) return response;
      const retryAfterSeconds = Number(response.headers.get("retry-after"));
      const delayMs = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
        ? Math.min(retryAfterSeconds * 1_000, 5_000)
        : 250 * 2 ** attempt;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    } catch (error) {
      lastError = error;
      if (attempt === attempts - 1) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Stockholm webbdiarium kunde inte nås");
}

function absoluteUrl(baseUrl: string, value: string): string {
  return new URL(value, `${baseUrl.replace(/\/$/, "/")}`).toString();
}

function readAttribute(html: string, name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = html.match(new RegExp(`${escaped}=["']([^"']+)["']`, "i"));
  return match?.[1] ?? null;
}

function decodeHtml(value: string): string {
  return value.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&");
}

function cookieHeader(headers: Headers): string {
  const headerBag = headers as HeadersWithSetCookie;
  const values = headerBag.getSetCookie?.() ?? (() => {
    const combined = headers.get("set-cookie");
    return combined ? combined.split(/,(?=\s*[^;,\s]+=)/) : [];
  })();
  return values.map((value) => value.split(";", 1)[0]?.trim()).filter(Boolean).join("; ");
}

async function mapWithConcurrency<T, R>(values: T[], concurrency: number, mapper: (value: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(values.length);
  let cursor = 0;
  async function worker() {
    while (cursor < values.length) {
      const index = cursor++;
      const value = values[index];
      if (value !== undefined) results[index] = await mapper(value);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, values.length) }, () => worker()));
  return results;
}

async function postSearch(
  fetchFn: FetchLike,
  endpoint: string,
  token: string,
  title: string,
  from: string,
  to: string,
  cookie: string
): Promise<StockholmRow[]> {
  const rows: StockholmRow[] = [];
  for (let start = 0; ; start += 100) {
    const form = new FormData();
    form.append("__RequestVerificationToken", token);
    form.append("RegisterPlanId", "");
    form.append("ErrandNumber", "");
    form.append("ErrandTitle", title);
    form.append("ErrandStatus", "");
    form.append("FromDate", from);
    form.append("ToDate", to);
    form.append("StartFromRow", String(start));
    const response = await fetchWithRetry(fetchFn, endpoint, {
      method: "POST",
      headers: { Cookie: cookie, Accept: "application/json" },
      body: form,
      cache: "no-store"
    });
    if (!response.ok) throw new Error(`Stockholm SearchDiary svarade ${response.status}`);
    const page = (await response.json()) as StockholmRow[];
    rows.push(...page);
    if (page.length < 100) break;
  }
  return rows;
}

async function postActs(
  fetchFn: FetchLike,
  endpoint: string,
  token: string,
  externalId: string,
  cookie: string,
  requestUrl: string
): Promise<NormalizedDocument[]> {
  const form = new FormData();
  form.append("__RequestVerificationToken", token);
  form.append("id", externalId);
  const response = await fetchWithRetry(fetchFn, endpoint, {
    method: "POST",
    headers: { Cookie: cookie, Accept: "application/json" },
    body: form,
    cache: "no-store"
  });
  if (!response.ok) throw new Error(`Stockholm GetErrandActs svarade ${response.status}`);
  const acts = (await response.json()) as StockholmAct[] | null;
  return (acts ?? []).flatMap((act) => act.id === undefined || act.id === null ? [] : [{
    externalId: String(act.id),
    type: act.type?.trim() || null,
    subtitle: act.subtitle?.trim() || null,
    status: act.status?.trim() || null,
    statusDate: act.date?.trim() || null,
    requestUrl
  }]);
}

export async function collectStockholmRecords(
  baseUrl: string,
  input: { from: string; to: string; runId: string; keywords?: SearchKeywordInput[] },
  fetchFn: FetchLike = fetch
): Promise<NormalizedRecord[]> {
  const appUrl = `${baseUrl.replace(/\/$/, "")}/app`;
  const page = await fetchWithRetry(fetchFn, appUrl, { headers: { Accept: "text/html" }, cache: "no-store" });
  if (!page.ok) throw new Error(`Stockholm webbdiarium svarade ${page.status}`);
  const html = await page.text();
  const token = readAttribute(html, "data-anti-forgery-token");
  const endpointAttr = readAttribute(html, "data-url-send-search-request");
  const actsEndpointAttr = readAttribute(html, "data-url-get-errand-acts-request");
  const cookie = cookieHeader(page.headers);
  if (!token || !endpointAttr || !actsEndpointAttr || !cookie) throw new Error("Stockholm webbdiarium saknar token, sessionscookie eller endpoint");

  const endpoint = absoluteUrl(baseUrl, decodeHtml(endpointAttr));
  const actsEndpoint = absoluteUrl(baseUrl, decodeHtml(actsEndpointAttr));
  const requestUrl = `${baseUrl.replace(/\/$/, "")}/kontakta-oss`;
  const windows = splitByCalendarYear(input.from, input.to);
  const allRows: Array<{ row: StockholmRow; keywordIds: string[] }> = [];
  for (const window of windows) {
    for (const keyword of resolveSearchKeywords(input.keywords)) {
      for (const term of keyword.queries) {
        for (const row of await postSearch(fetchFn, endpoint, token, term, window.from, window.to, cookie)) {
          allRows.push({ row, keywordIds: [keyword.id] });
        }
      }
    }
  }

  const records = new Map<string, NormalizedRecord>();
  for (const { row, keywordIds } of allRows) {
    const title = row.ErrandTitle?.trim();
    const externalId = row.ErrandId?.trim();
    if (!title || !externalId) continue;
    const existing = records.get(externalId);
    if (existing) {
      existing.matchedKeywordIds = [...new Set([...(existing.matchedKeywordIds ?? []), ...keywordIds])];
      continue;
    }
    records.set(externalId, {
      externalId,
      municipalityId: STOCKHOLM_MUNICIPALITY_ID,
      diaryNumber: row.ErrandNumber?.trim() || null,
      title,
      status: row.ErrandStatus?.trim() || null,
      registeredDate: row.ErrandStartDate?.trim() || null,
      classificationCode: row.RegisterPlanCode?.trim() || null,
      sourceUrl: appUrl,
      confidence: confidenceForKeywordMatch(title, row.RegisterPlanCode, keywordIds),
      rawMetadata: {
        errandId: externalId,
        registerPlanLabel: row.RegisterPlanLabel ?? null,
        registerPlanDesignation: row.RegisterPlanDesignation ?? null,
        runId: input.runId
      },
      documents: [],
      matchedKeywordIds: keywordIds
    });
  }
  const normalized = [...records.values()].filter((record) => record.confidence !== "irrelevant");
  const documents = await mapWithConcurrency(normalized, 3, (record) =>
    postActs(fetchFn, actsEndpoint, token, record.externalId, cookie, requestUrl)
  );
  return normalized.map((record, index) => ({ ...record, documents: documents[index] ?? [] }));
}

export const stockholmAdapter = {
  id: "stockholm-webbdiarium",
  kind: "http-json" as const,
  collect: (input: { from: string; to: string; runId: string; keywords?: SearchKeywordInput[] }) =>
    collectStockholmRecords(
      process.env.STOCKHOLM_SOURCE_BASE_URL ?? "https://etjanster.stockholm.se/MiljoforvaltningensDiarium",
      input
    )
};
