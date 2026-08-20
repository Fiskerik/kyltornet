import { describe, expect, it, vi } from "vitest";
import { collectNorrkopingRecords } from "./norrkoping";

describe("collectNorrkopingRecords", () => {
  it("searches cases and documents, paginates by API contract and merges a case", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/cases/") {
        return url.searchParams.get("query") === "kyltorn"
          ? Response.json({ cases: [{ id: "MN 2026/10", description: "Anmälan om kyltorn, Testgatan 1", board: "Miljö", date: "2026-08-01" }], total: 1 })
          : Response.json({ cases: [], total: 0 });
      }
      if (url.pathname === "/api/documents/") {
        return url.searchParams.get("query") === "kyl-torn"
          ? Response.json({ documents: [{ id: "MN 2026/10-1", title: "Anmälan om kyltorn", date: "2026-08-02" }], total: 1 })
          : Response.json({ documents: [], total: 0 });
      }
      if (url.pathname === "/api/cases/MN%202026%2F10/" || decodeURIComponent(url.pathname) === "/api/cases/MN 2026/10/") {
        return Response.json({ case: { id: "MN 2026/10", description: "Anmälan om kyltorn, Testgatan 1", board: "Miljö", unit: "Miljökontoret", date: "2026-08-01", officer: "Testperson", documents: [{ id: "MN 2026/10-1", title: "Anmälan", date: "2026-08-02" }] } });
      }
      if (url.pathname.includes("/api/documents/")) {
        return Response.json({ document: { id: "MN 2026/10-1", title: "Anmälan om kyltorn", case: "MN 2026/10", board: "Miljö", date: "2026-08-02" } });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const records = await collectNorrkopingRecords("https://diariet.example", { from: "2026-08-01", to: "2026-08-20", runId: "run" }, fetchMock);

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ municipalityId: "norrkoping", diaryNumber: "MN 2026/10" });
    expect(records[0]?.documents).toHaveLength(1);
    expect(records[0]?.rawMetadata.coverageWarning).toContain("bygg- och miljökontorets");
    expect(records[0]?.rawMetadata.matchedTerms).toEqual(["kyltorn", "kyl-torn"]);
  });
});
