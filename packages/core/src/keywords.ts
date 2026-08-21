import type { Confidence, SearchKeywordInput } from "./types";
import { classifyTitle } from "./classify";

export type ResolvedSearchKeyword = Omit<SearchKeywordInput, "queries"> & { queries: string[] };

export const DEFAULT_SEARCH_KEYWORD: ResolvedSearchKeyword = {
  id: "kyltorn",
  keyword: "kyltorn",
  queries: ["kyltorn", "kyl-torn", "kyl torn"]
};

/** Resolve old callers (which don't know about keyword configuration) to the built-in search. */
export function resolveSearchKeywords(input?: SearchKeywordInput[]): ResolvedSearchKeyword[] {
  const source = input?.length ? input : [DEFAULT_SEARCH_KEYWORD];
  const seen = new Set<string>();
  const result: ResolvedSearchKeyword[] = [];
  for (const item of source) {
    const id = item.id.trim();
    const keyword = item.keyword.trim();
    const configuredQueries = (item.queries ?? [])
      .map((query) => query.trim())
      .filter(Boolean)
      .map((query) => query.endsWith("*") ? query.slice(0, -1).trim() : query)
      .filter(Boolean);
    const queries = configuredQueries.length
      ? configuredQueries
      : keyword.toLocaleLowerCase("sv-SE") === "kyltorn"
        ? DEFAULT_SEARCH_KEYWORD.queries
        : [keyword.endsWith("*") ? keyword.slice(0, -1).trim() : keyword];
    if (!id || !keyword || !queries.length || seen.has(id)) continue;
    seen.add(id);
    result.push({ id, keyword, queries: [...new Set(queries)] });
  }
  return result.length ? result : [DEFAULT_SEARCH_KEYWORD];
}

/** A source hit is authoritative evidence for the configured keyword, even if the old
 * cooling-tower title classifier cannot recognize the custom term. */
export function confidenceForKeywordMatch(
  title: string,
  classificationCode: string | null | undefined,
  matchedKeywordIds: readonly string[]
): Confidence {
  const confidence = classifyTitle(title, classificationCode);
  return confidence === "irrelevant" && matchedKeywordIds.length > 0 ? "review" : confidence;
}
