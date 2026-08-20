export type ParsedSearchKeyword = {
  keyword: string;
  normalizedKeyword: string;
};

const MAX_SEARCH_KEYWORDS = 20;
const MIN_SEARCH_KEYWORD_LENGTH = 2;
const MAX_SEARCH_KEYWORD_LENGTH = 80;

export function normalizeSearchKeyword(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("sv-SE");
}

export function cleanSearchKeyword(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function parseSearchKeywords(
  value: unknown,
  fallback: string[] = ["kyltorn"]
): { values?: ParsedSearchKeyword[]; error?: string } {
  const candidate = value === undefined ? fallback : value;
  if (!Array.isArray(candidate)) return { error: "Sökorden måste vara en lista" };

  const seen = new Set<string>();
  const values: ParsedSearchKeyword[] = [];
  for (const item of candidate) {
    if (typeof item !== "string") return { error: "Varje sökord måste vara text" };
    const keyword = cleanSearchKeyword(item);
    if (keyword.length < MIN_SEARCH_KEYWORD_LENGTH || keyword.length > MAX_SEARCH_KEYWORD_LENGTH) {
      return { error: "Sökord måste vara mellan 2 och 80 tecken" };
    }
    const normalizedKeyword = normalizeSearchKeyword(keyword);
    if (seen.has(normalizedKeyword)) return { error: "Sökorden måste vara unika (oberoende av versaler)" };
    seen.add(normalizedKeyword);
    values.push({ keyword, normalizedKeyword });
  }
  if (values.length > MAX_SEARCH_KEYWORDS) return { error: "Du kan ha högst 20 aktiva sökord" };
  if (!seen.has("kyltorn")) return { error: "Sökordet kyltorn måste finnas" };
  return { values };
}

export const SEARCH_KEYWORD_LIMITS = {
  minLength: MIN_SEARCH_KEYWORD_LENGTH,
  maxLength: MAX_SEARCH_KEYWORD_LENGTH,
  maxCount: MAX_SEARCH_KEYWORDS
} as const;
