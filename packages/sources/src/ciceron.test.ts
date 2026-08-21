import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { collectCiceronRecords } from "./ciceron";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/ciceron.json", import.meta.url), "utf8")) as Record<string, unknown>;

describe("collectCiceronRecords", () => {
  it("uses the public JSON-RPC session, paginates, and normalizes a matched document", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { method: string };
      const result = request.method.endsWith(":Test") ? { result: "ok" }
        : request.method.endsWith(":Search") ? fixture.search
          : request.method.endsWith(":ReadItems") ? { result: JSON.stringify(fixture.items) }
            : fixture.detail;
      return Response.json({ jsonrpc: "2.0", result, session_id: "session" });
    });

    const records = await collectCiceronRecords(
      "https://diarium.example",
      "halmstad",
      {
        from: "2026-08-20",
        to: "2026-08-20",
        runId: "run",
        keywords: [{ id: "kyltorn", keyword: "kyltorn", queries: ["kyltorn"] }]
      },
      fetchMock
    );

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      externalId: "4:167506",
      municipalityId: "halmstad",
      diaryNumber: "2026/00091",
      title: "Anmälan om kyltorn, Industrigatan 1",
      registeredDate: "2026-08-19",
      matchedKeywordIds: ["kyltorn"]
    });
    expect(records[0]?.documents[0]).toMatchObject({ externalId: "167506", type: "Handling" });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("fails closed if a single day reaches the public result cap", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { method: string };
      return Response.json({
        jsonrpc: "2.0",
        result: request.method.endsWith(":Test") ? { result: "ok" } : { result: "{\"hits\":250}" },
        session_id: "session"
      });
    });
    await expect(collectCiceronRecords(
      "https://diarium.example",
      "boras",
      { from: "2026-08-20", to: "2026-08-20", runId: "run", keywords: [{ id: "x", keyword: "x", queries: ["x"] }] },
      fetchMock
    )).rejects.toThrow(/publiceras inte partiellt/);
  });

  it("fails closed instead of dropping a hit without a session item id", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { method: string };
      const result = request.method.endsWith(":Test") ? { result: "ok" }
        : request.method.endsWith(":Search") ? fixture.search
          : request.method.endsWith(":ReadItems") ? { results: [{ ...(fixture.items as { results: Record<string, unknown>[] }).results[0], id: null }] }
            : fixture.detail;
      return Response.json({ jsonrpc: "2.0", result, session_id: "session" });
    });
    await expect(collectCiceronRecords(
      "https://diarium.example",
      "halmstad",
      { from: "2026-08-20", to: "2026-08-20", runId: "run", keywords: [{ id: "x", keyword: "x", queries: ["x"] }] },
      fetchMock
    )).rejects.toThrow(/saknar sessions-id/);
  });
});
