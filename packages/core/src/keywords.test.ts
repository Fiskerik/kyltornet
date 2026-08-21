import { describe, expect, it } from "vitest";
import { confidenceForKeywordMatch, DEFAULT_SEARCH_KEYWORD, resolveSearchKeywords } from "./keywords";

describe("search keywords", () => {
  it("keeps the legacy kyltorn query variants for old callers", () => {
    expect(resolveSearchKeywords()).toEqual([DEFAULT_SEARCH_KEYWORD]);
  });

  it("retains explicit custom matches as review when the cooling-tower classifier does not know them", () => {
    expect(confidenceForKeywordMatch("Tillsyn av evaporativ kylning", null, ["custom-id"])).toBe("review");
  });

  it("treats a trailing star as a prefix search without sending the wildcard to public diaries", () => {
    expect(resolveSearchKeywords([{ id: "kw", keyword: "köldmed*", queries: ["köldmed*"] }])).toMatchObject([
      { id: "kw", keyword: "köldmed*", queries: ["köldmed"] }
    ]);
  });
});
