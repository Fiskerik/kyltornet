import { describe, expect, it, vi } from "vitest";
import { collectStockholmRecords } from "./stockholm";

describe("collectStockholmRecords", () => {
  it("reads the public token and deduplicates query overlap", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/app")) {
        return new Response(
          `<div data-anti-forgery-token='token' data-url-send-search-request='/Proxy/SearchDiary' data-url-get-errand-acts-request='/Proxy/GetErrandActs'></div>`,
          { headers: { "set-cookie": "SMIDENTITY=session; Path=/" } }
        );
      }
      if (url.endsWith("/Proxy/GetErrandActs")) {
        return Response.json([{ id: 1, type: "Anmälan hälsoskyddsverksamhet", status: "Inkommen", date: "2026-06-10" }]);
      }
      const body = String((init?.body as FormData).get("ErrandTitle"));
      return Response.json(
        body === "kyltorn"
          ? [
              {
                ErrandId: "id-1",
                ErrandNumber: "2026-1",
                ErrandTitle: "Anmälan av kyltorn",
                RegisterPlanCode: "6.8.2",
                ErrandStatus: "Avslutat",
                ErrandStartDate: "2026-06-10"
              }
            ]
          : []
      );
    });

    const records = await collectStockholmRecords(
      "https://example.test/diarium",
      { from: "2026-06-01", to: "2026-06-12", runId: "run-1" },
      fetchMock
    );
    expect(records).toHaveLength(1);
    expect(records[0]?.externalId).toBe("id-1");
    expect(records[0]?.documents[0]?.type).toBe("Anmälan hälsoskyddsverksamhet");
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("searches configured keywords independently and records every matching keyword", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/app")) {
        return new Response(`<div data-anti-forgery-token='token' data-url-send-search-request='/Proxy/SearchDiary' data-url-get-errand-acts-request='/Proxy/GetErrandActs'></div>`, { headers: { "set-cookie": "SMIDENTITY=session; Path=/" } });
      }
      if (url.endsWith("/Proxy/GetErrandActs")) return Response.json([]);
      const term = String((init?.body as FormData).get("ErrandTitle"));
      return Response.json(term === "kyltorn" || term === "driftstopp" ? [{ ErrandId: "same", ErrandTitle: "Tillsyn av driftstopp", ErrandStartDate: "2026-08-01" }] : []);
    });

    const records = await collectStockholmRecords("https://example.test/diarium", {
      from: "2026-08-01",
      to: "2026-08-01",
      runId: "run-2",
      keywords: [
        { id: "keyword-kyltorn", keyword: "kyltorn", queries: ["kyltorn"] },
        { id: "keyword-driftstopp", keyword: "driftstopp", queries: ["driftstopp"] }
      ]
    }, fetchMock);

    expect(records).toHaveLength(1);
    expect(records[0]?.matchedKeywordIds).toEqual(["keyword-kyltorn", "keyword-driftstopp"]);
    expect(records[0]?.confidence).toBe("review");
  });
});
