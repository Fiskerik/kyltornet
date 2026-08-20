import { confidenceForKeywordMatch, resolveSearchKeywords, type NormalizedDocument, type NormalizedRecord, type SearchKeywordInput } from "@kyltornet/core";

type FetchLike = typeof fetch;
type RpcEnvelope = { result?: { result?: unknown }; session_id?: string; error?: { message?: string } };
type SearchItem = { id?: string; title?: string; diarie?: string; diary_name?: string; object_link?: string; security?: string; handler?: string; contains_files?: boolean };
type DetailDocument = { id?: string | number; dok_id?: string | number; name?: string; title?: string; subtitle?: string; type?: string; filename_b64?: string };

function decodeResult(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try { return JSON.parse(value); } catch { return value; }
}

async function rpc(fetchFn: FetchLike, endpoint: string, method: string, params: Record<string, unknown>, sessionId?: string): Promise<RpcEnvelope> {
  const response = await fetchFn(endpoint, { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify({ jsonrpc: "2.0", method, params, ...(sessionId ? { session_id: sessionId } : {}) }), signal: AbortSignal.timeout(60_000), cache: "no-store" });
  if (!response.ok) throw new Error(`Södertälje diarium svarade ${response.status}`);
  const envelope = await response.json() as RpcEnvelope;
  if (envelope.error) throw new Error(envelope.error.message ?? "Södertälje JSON-RPC returnerade ett fel");
  return envelope;
}

function detailDocuments(baseUrl: string, value: Record<string, unknown>): NormalizedDocument[] {
  const candidates = [value.documents, value.files].flatMap((item) => Array.isArray(item) ? item : []) as DetailDocument[];
  return candidates.flatMap((document) => {
    const id = document.id ?? document.dok_id;
    if (id === undefined || id === null) return [];
    const requestUrl = document.filename_b64
      ? `${baseUrl.replace(/\/$/, "")}/download/document?filename=${encodeURIComponent(document.filename_b64)}&id=${encodeURIComponent(String(id))}`
      : baseUrl;
    return [{ externalId: String(id), type: document.title ?? document.name ?? document.type ?? "Diariehandling", subtitle: document.subtitle ?? null, status: "Publicerad", statusDate: null, requestUrl }];
  });
}

export async function collectSodertaljeRecords(baseUrl: string, input: { from: string; to: string; runId: string; keywords?: SearchKeywordInput[] }, fetchFn: FetchLike = fetch): Promise<NormalizedRecord[]> {
  const endpoint = `${baseUrl.replace(/\/$/, "")}/json`;
  const test = await rpc(fetchFn, endpoint, "CiceronsokServer:Test", {});
  const sessionId = test.session_id;
  if (!sessionId) throw new Error("Södertälje diarium returnerade ingen session");
  const records = new Map<string, NormalizedRecord>();
  for (const [keywordIndex, keyword] of resolveSearchKeywords(input.keywords).entries()) {
    for (const [termIndex, term] of keyword.queries.entries()) {
    const searchId = `kyltorn-${input.runId}-${keywordIndex}-${termIndex}`;
    const search = await rpc(fetchFn, endpoint, "CiceronsokServer:Search", { search_id: searchId, doctype: 6, text: term, param: JSON.stringify({ hasFiles: false, from_date: input.from, to_date: input.to }) }, sessionId);
    const searchResult = decodeResult(search.result?.result) as { hits?: number } | null;
    const hits = Number(searchResult?.hits ?? 0);
    for (let offset = 0; offset < Math.min(hits, 250); offset += 10) {
      const page = await rpc(fetchFn, endpoint, "CiceronsokServer:ReadItems", { search_id: searchId, offset, limit: 10 }, sessionId);
      const decoded = decodeResult(page.result?.result) as SearchItem[] | { items?: SearchItem[] } | null;
      const items = Array.isArray(decoded) ? decoded : decoded?.items ?? [];
      for (const item of items) {
        if (!item.id || !item.title) continue;
        const detailsResponse = await rpc(fetchFn, endpoint, "CiceronsokServer:ReadObjectDetails", { search_id: searchId, id: item.id }, sessionId);
        const outer = decodeResult(detailsResponse.result?.result) as { value?: unknown } | Record<string, unknown> | null;
        const details = decodeResult(outer && "value" in outer ? outer.value : outer) as Record<string, unknown> | null ?? {};
        const diaryNumber = item.diarie || (typeof details.diarie === "string" ? details.diarie : null);
        const externalId = `${item.diary_name ?? "diarium"}:${diaryNumber ?? item.id}`;
        const sourceUrl = item.object_link ? new URL(item.object_link, `${baseUrl.replace(/\/$/, "")}/`).toString() : baseUrl;
        const documents = detailDocuments(baseUrl, details);
        const existing = records.get(externalId);
        if (existing) {
          existing.matchedKeywordIds = [...new Set([...(existing.matchedKeywordIds ?? []), keyword.id])];
          continue;
        }
        records.set(externalId, {
          externalId,
          municipalityId: "sodertalje",
          diaryNumber,
          title: item.title,
          status: typeof details.status === "string" ? details.status : null,
          registeredDate: [details.registered_date, details.date, details.motedat].find((value) => typeof value === "string") as string | undefined ?? null,
          classificationCode: item.diary_name ?? null,
          sourceUrl,
          confidence: confidenceForKeywordMatch(item.title, null, [keyword.id]),
          rawMetadata: { diaryName: item.diary_name ?? null, security: item.security ?? null, handler: item.handler ?? null, containsFiles: item.contains_files ?? null, runId: input.runId },
          documents,
          matchedKeywordIds: [keyword.id]
        });
      }
    }
  }
  }
  return [...records.values()].filter((record) => record.confidence !== "irrelevant");
}

export const sodertaljeAdapter = {
  id: "manual-sodertalje",
  kind: "http-json" as const,
  collect: (input: { from: string; to: string; runId: string; keywords?: SearchKeywordInput[] }) => collectSodertaljeRecords(process.env.SODERTALJE_SOURCE_BASE_URL ?? "https://diariet.sodertalje.se", input)
};
