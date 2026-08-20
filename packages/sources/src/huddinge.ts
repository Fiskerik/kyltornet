import { confidenceForKeywordMatch, resolveSearchKeywords, type NormalizedDocument, type NormalizedRecord, type SearchKeywordInput } from "@kyltornet/core";
import { load } from "cheerio";

type FetchLike = typeof fetch;
type SearchKind = "case" | "document";
type HiddenFields = Record<string, string>;


function cookieHeader(headers: Headers): string {
  const values = (headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.()
    ?? [headers.get("set-cookie") ?? ""];
  return values.map((value) => value.split(";", 1)[0]?.trim()).filter(Boolean).join("; ");
}

function absolute(baseUrl: string, relative: string) {
  return new URL(relative, `${baseUrl.replace(/\/$/, "")}/`).toString();
}

function searchConfig(kind: SearchKind, term: string, from: string, to: string): Record<string, string> {
  if (kind === "case") return {
    ddlDiaries: "",
    txtSubject: term,
    txtDno: "",
    txtFromDateReg: from,
    txtToDateReg: to,
    txtFromDateEnd: "",
    txtToDateEnd: "",
    btnAdvancedSearch: "Sök"
  };
  return {
    ddlDocDiaries: "",
    ddlDocumentDirection: "",
    txtDNONumberOrIDN: "",
    txtDocument_Name: term,
    txtFromDateReg: from,
    txtToDateReg: to,
    txtFromArrivalDate: "",
    txtToArrivalDate: "",
    btnAdvancedSearch: "Sök"
  };
}

async function search(
  fetchFn: FetchLike,
  baseUrl: string,
  kind: SearchKind,
  term: string,
  from: string,
  to: string
): Promise<string[]> {
  const view = kind === "case" ? "ac" : "ad";
  const url = absolute(baseUrl, `search.aspx?view=${view}`);
  const initial = await fetchFn(url, { headers: { Accept: "text/html" }, signal: AbortSignal.timeout(60_000), cache: "no-store" });
  if (!initial.ok) throw new Error(`Huddinge söksida svarade ${initial.status}`);
  const cookie = cookieHeader(initial.headers);
  const $ = load(await initial.text());
  const hidden: HiddenFields = {};
  $("input[type=hidden][name]").each((_, element) => {
    const name = $(element).attr("name");
    if (name) hidden[name] = $(element).attr("value") ?? "";
  });
  const body = new URLSearchParams({ ...hidden, __EVENTTARGET: "", __EVENTARGUMENT: "", __LASTFOCUS: "", ...searchConfig(kind, term, from, to) });
  const response = await fetchFn(url, {
    method: "POST",
    headers: { Accept: "text/html", "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie },
    body,
    signal: AbortSignal.timeout(120_000),
    cache: "no-store"
  });
  if (!response.ok) throw new Error(`Huddinge diariesökning svarade ${response.status}`);
  const result = load(await response.text());
  const links = new Set<string>();
  const selector = kind === "case" ? 'a[href*="case.aspx?"]' : 'a[href*="Document.aspx?"]';
  result(selector).each((_, element) => {
    const href = result(element).attr("href");
    if (!href) return;
    const parsed = new URL(absolute(baseUrl, href));
    const diaryRef = parsed.searchParams.get("diaryref");
    const caseRef = parsed.searchParams.get("caseref");
    if (diaryRef && caseRef) links.add(absolute(baseUrl, `case.aspx?diaryref=${encodeURIComponent(diaryRef)}&caseref=${encodeURIComponent(caseRef)}`));
  });
  return [...links];
}

function detailValue($: ReturnType<typeof load>, label: RegExp): string | null {
  let value: string | null = null;
  $("td.tdGuide").each((_, element) => {
    if (!value && label.test($(element).text().trim())) {
      value = $(element).next("td.tdText").text().trim()
        || $(element).closest("tr").nextAll("tr").first().find("td.tdText").text().trim()
        || null;
    }
  });
  return value;
}

async function collectCase(fetchFn: FetchLike, caseUrl: string, runId: string, matchedKeywordIds: string[]): Promise<NormalizedRecord | null> {
  const response = await fetchFn(caseUrl, { headers: { Accept: "text/html" }, signal: AbortSignal.timeout(60_000), cache: "no-store" });
  if (!response.ok) throw new Error(`Huddinge ärendesida svarade ${response.status}`);
  const $ = load(await response.text());
  const parsedUrl = new URL(caseUrl);
  const diaryRef = parsedUrl.searchParams.get("diaryref");
  const caseRef = parsedUrl.searchParams.get("caseref");
  const diaryNumber = $("#lblCaseDno").text().trim() || null;
  const title = $("#lblCaseSubject").text().trim();
  if (!diaryRef || !caseRef || !title) return null;
  const documents: NormalizedDocument[] = [];
  $('a[href*="Document.aspx?"]').each((_, element) => {
    const href = $(element).attr("href");
    if (!href) return;
    const documentUrl = new URL(href, caseUrl).toString();
    const externalId = new URL(documentUrl).searchParams.get("docuref");
    if (!externalId || documents.some((document) => document.externalId === externalId)) return;
    const cells = $(element).closest("tr").find("td").map((__, cell) => $(cell).text().trim()).get();
    documents.push({
      externalId,
      type: cells[2] || "Diariehandling",
      subtitle: cells[0] && diaryNumber ? `${diaryNumber}:${cells[0]}` : cells[0] || null,
      status: null,
      statusDate: cells[1] || null,
      requestUrl: documentUrl
    });
  });
  const caseType = detailValue($, /^Ärendetyp$/i);
  return {
    externalId: `${diaryRef}:${caseRef}`,
    municipalityId: "huddinge",
    diaryNumber,
    title,
    status: detailValue($, /^Ärendestatus$/i),
    registeredDate: detailValue($, /^Reg\.datum$/i),
    classificationCode: caseType?.match(/^\S+/)?.[0] ?? null,
    sourceUrl: caseUrl,
    confidence: confidenceForKeywordMatch(title, caseType, matchedKeywordIds),
    rawMetadata: {
      diaryRef,
      caseRef,
      caseType,
      department: detailValue($, /^Avdelning$/i),
      handler: detailValue($, /^Handläggare$/i),
      closedDate: detailValue($, /^Avsl\.datum$/i),
      registratorEmail: "mbf@huddinge.se",
      runId
    },
    documents,
    matchedKeywordIds
  };
}

async function mapWithConcurrency<T, R>(items: T[], mapper: (item: T) => Promise<R>): Promise<R[]> {
  const output: R[] = [];
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(3, items.length) }, async () => {
    while (cursor < items.length) {
      const item = items[cursor++];
      if (item !== undefined) output.push(await mapper(item));
    }
  }));
  return output;
}

export async function collectHuddingeRecords(
  baseUrl: string,
  input: { from: string; to: string; runId: string; keywords?: SearchKeywordInput[] },
  fetchFn: FetchLike = fetch
): Promise<NormalizedRecord[]> {
  const caseUrls = new Map<string, Set<string>>();
  for (const keyword of resolveSearchKeywords(input.keywords)) {
    for (const term of keyword.queries) {
      for (const kind of ["case", "document"] as const) {
        for (const url of await search(fetchFn, baseUrl, kind, term, input.from, input.to)) {
          const ids = caseUrls.get(url) ?? new Set<string>();
          ids.add(keyword.id);
          caseUrls.set(url, ids);
        }
      }
    }
  }
  const records = await mapWithConcurrency([...caseUrls.entries()], ([url, ids]) => collectCase(fetchFn, url, input.runId, [...ids]));
  return records.filter((record): record is NormalizedRecord => Boolean(record && record.confidence !== "irrelevant"));
}

export const huddingeAdapter = {
  id: "manual-huddinge",
  kind: "html" as const,
  collect: (input: { from: string; to: string; runId: string; keywords?: SearchKeywordInput[] }) =>
    collectHuddingeRecords(process.env.HUDDINGE_SOURCE_BASE_URL ?? "https://externtdiarium.huddinge.se", input)
};
