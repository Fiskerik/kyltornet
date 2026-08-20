import { describe, expect, it, vi } from "vitest";
import { collectSolnaRecords } from "./solna";

describe("collectSolnaRecords", () => {
  it("uses the opaque MHN subject id and splits long ranges into quarters", async () => {
    const searches: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.includes("getsubjectareas")) return Response.json([{ id: 7, uniqueId: "opaque-MHN", name: "Miljö- och hälsoskyddsnämnden" }]);
      if (url.includes("/search/")) { searches.push(JSON.parse(String(init?.body))); return Response.json({ documents: [], cases: [] }); }
      throw new Error(`Unexpected ${url}`);
    });
    const rows = await collectSolnaRecords("https://example.test/Lex2PublishWasm", { from: "2026-01-01", to: "2026-08-20", runId: "run" }, fetchMock);
    expect(rows).toEqual([]);
    expect(searches).toHaveLength(9);
    expect(searches.every((search) => (search.subjects as string[])[0] === "opaque-MHN")).toBe(true);
    expect(searches[0]).toMatchObject({ fromDate: "2026-01-01T00:00:00Z", toDate: "2026-03-31T23:59:59Z", searchText: "kyltorn" });
  });
});
