import { describe, expect, it, vi } from "vitest";
import { collectVarmdoRecords } from "./varmdo";

describe("collectVarmdoRecords", () => {
  it("groups matching documents into one diary case", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => new Response(String(input).includes("kyltorn") ? `<ul><li id="documentrow_2026-24-2"><a href="/Journal/SearchRelated?caseYear=2026&amp;sequenceNumber=24&amp;documentNumber=2"><span class="document-card-title">Anmälan om kyltorn, Testvägen 2</span></a><div class="detailsList"><div class="documentDetailHeader">Dokumentnummer</div><div class="documentDetailContent">2026BM/44-2</div></div><div class="detailsList"><div class="documentDetailHeader">Ärende</div><div class="documentDetailContent">Anmälan om kyltorn, Testvägen 2</div></div><div class="detailsList"><div class="documentDetailHeader">Diariedatum</div><div class="documentDetailContent">2026-08-01</div></div></li></ul>` : ""));
    const rows = await collectVarmdoRecords("https://example.test", { from: "2026-01-01", to: "2026-08-20", runId: "run" }, fetchMock);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ externalId: "2026:24", diaryNumber: "2026BM/44", municipalityId: "varmdo" });
    expect(rows[0]?.documents).toHaveLength(1);
  });
});
