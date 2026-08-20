import { classifyTitle, splitByCalendarYear, type NormalizedRecord, STOCKHOLM_MUNICIPALITY_ID } from "@kyltornet/core";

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
    const response = await fetchFn(endpoint, {
      method: "POST",
      headers: { Cookie: cookie, Accept: "application/json" },
      body: form,
      signal: AbortSignal.timeout(120_000)
    });
    if (!response.ok) throw new Error(`Stockholm SearchDiary svarade ${response.status}`);
    const page = (await response.json()) as StockholmRow[];
    rows.push(...page);
    if (page.length < 100) break;
  }
  return rows;
}

export async function collectStockholmRecords(
  baseUrl: string,
  input: { from: string; to: string; runId: string },
  fetchFn: FetchLike = fetch
): Promise<NormalizedRecord[]> {
  const appUrl = `${baseUrl.replace(/\/$/, "")}/app`;
  const page = await fetchFn(appUrl, { headers: { Accept: "text/html" }, signal: AbortSignal.timeout(120_000) });
  if (!page.ok) throw new Error(`Stockholm webbdiarium svarade ${page.status}`);
  const html = await page.text();
  const token = readAttribute(html, "data-anti-forgery-token");
  const endpointAttr = readAttribute(html, "data-url-send-search-request");
  const cookie = page.headers.get("set-cookie")?.split(",").map((part) => part.split(";")[0]).join("; ") ?? "";
  if (!token || !endpointAttr) throw new Error("Stockholm webbdiarium saknar token eller sök-endpoint");

  const endpoint = absoluteUrl(baseUrl, decodeHtml(endpointAttr));
  const windows = splitByCalendarYear(input.from, input.to);
  const terms = ["kyltorn", "kyl-torn", "kyl torn"];
  const allRows: StockholmRow[] = [];
  for (const window of windows) {
    for (const term of terms) allRows.push(...(await postSearch(fetchFn, endpoint, token, term, window.from, window.to, cookie)));
  }

  const records = new Map<string, NormalizedRecord>();
  for (const row of allRows) {
    const title = row.ErrandTitle?.trim();
    const externalId = row.ErrandId?.trim();
    if (!title || !externalId) continue;
    records.set(externalId, {
      externalId,
      municipalityId: STOCKHOLM_MUNICIPALITY_ID,
      diaryNumber: row.ErrandNumber?.trim() || null,
      title,
      status: row.ErrandStatus?.trim() || null,
      registeredDate: row.ErrandStartDate?.trim() || null,
      classificationCode: row.RegisterPlanCode?.trim() || null,
      sourceUrl: appUrl,
      confidence: classifyTitle(title, row.RegisterPlanCode),
      rawMetadata: {
        errandId: externalId,
        registerPlanLabel: row.RegisterPlanLabel ?? null,
        registerPlanDesignation: row.RegisterPlanDesignation ?? null,
        runId: input.runId
      }
    });
  }
  return [...records.values()].filter((record) => record.confidence !== "irrelevant");
}

export const stockholmAdapter = {
  id: "stockholm-webbdiarium",
  kind: "http-json" as const,
  collect: (input: { from: string; to: string; runId: string }) =>
    collectStockholmRecords(
      process.env.STOCKHOLM_SOURCE_BASE_URL ?? "https://etjanster.stockholm.se/MiljoforvaltningensDiarium",
      input
    )
};
