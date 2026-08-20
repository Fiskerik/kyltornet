import { describe, expect, it, vi } from "vitest";
import { collectStockholmRecords } from "./stockholm";

describe("collectStockholmRecords", () => {
  it("reads the public token and deduplicates query overlap", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/app")) {
        return new Response(
          `<div data-anti-forgery-token='token' data-url-send-search-request='/Proxy/SearchDiary'></div>`,
          { headers: { "set-cookie": "SMIDENTITY=session; Path=/" } }
        );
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
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
