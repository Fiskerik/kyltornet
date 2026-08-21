import { describe, expect, it, vi } from "vitest";
import fixture from "./fixtures/vasteras.json";
import { collectVasterasRecords } from "./vasteras";

describe("collectVasterasRecords", () => {
  it("keeps a custom keyword hit and forwards its query to the diary", async () => {
    const searches: string[] = [];
    const fetchMock = vi.fn<typeof fetch>(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { method: string; params: Record<string, unknown> };
      if (request.method.endsWith(":Test")) return Response.json({ session_id: "session" });
      if (request.method.endsWith(":Search")) {
        searches.push(String(request.params.text));
        return Response.json({ result: { result: JSON.stringify(fixture.search) } });
      }
      if (request.method.endsWith(":ReadItems")) return Response.json({ result: { result: JSON.stringify(fixture.search.items) } });
      return Response.json({ result: { result: JSON.stringify(fixture.details) } });
    });

    const records = await collectVasterasRecords("https://example.test", {
      from: "2026-08-20",
      to: "2026-08-20",
      runId: "custom-keyword",
      keywords: [{ id: "keyword-koldmedia", keyword: "köldmedia", queries: ["köldmedia"] }]
    }, fetchMock);

    expect(searches).toEqual(["köldmedia"]);
    expect(records[0]?.matchedKeywordIds).toEqual(["keyword-koldmedia"]);
  });

  it("opens a Ciceron session, searches MOKN documents and keeps two documents in one case separate", async () => {
    const calls: Array<{ method: string; params: Record<string, unknown> }> = [];
    const fetchMock = vi.fn<typeof fetch>(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { method: string; params: Record<string, unknown> };
      calls.push(request);
      if (request.method.endsWith(":Test")) return Response.json({ result: { result: "ok" }, session_id: "session-1" });
      if (request.method.endsWith(":Search")) {
        const parameter = JSON.parse(String(request.params.param)) as Record<string, unknown>;
        expect(parameter.diary).toBe("MOKN");
        expect(request.params.doctype).toBe(4);
        return Response.json({ result: { result: JSON.stringify(fixture.search) } });
      }
      if (request.method.endsWith(":ReadItems")) {
        expect(Number(request.params.limit)).toBeLessThanOrEqual(100);
        return Response.json({ result: { result: JSON.stringify(fixture.search.items) } });
      }
      expect(request.method).toContain(":ReadObjectDetails");
      const id = Number(request.params.id);
      return Response.json({ result: { result: JSON.stringify({ value: JSON.stringify({ ...fixture.details, dok_id: id === 17 ? "9001" : "9002" }) }) } });
    });

    const records = await collectVasterasRecords("https://example.test/diarium", {
      from: "2024-12-30",
      to: "2025-01-02",
      runId: "run-1"
    }, fetchMock);

    expect(records).toHaveLength(2);
    expect(records[0]).toMatchObject({
      externalId: "MOKN:4:MOKN 2026/00042:9001",
      municipalityId: "vasteras",
      diaryNumber: "MOKN 2026/00042",
      status: "Pågående",
      registeredDate: "2026-08-01",
      classificationCode: "6.8.2"
    });
    expect(records[1]?.externalId).toBe("MOKN:4:MOKN 2026/00042:9002");
    expect(records[0]?.sourceUrl).toBe("https://example.test/diarium/?t=4&d=9001&n=MOKN");
    expect(records[0]?.documents[0]).toMatchObject({
      externalId: "9001",
      type: "Anmälan av kyltorn, Testgatan 1",
      requestUrl: "https://example.test/diarium/?t=4&d=9001&n=MOKN"
    });

    const searches = calls.filter((call) => call.method.endsWith(":Search"));
    expect(searches).toHaveLength(6);
    expect(searches[0]?.params.text).toBe("kyltorn");
    expect(searches[3]?.params.text).toBe("kyltorn");
    expect(JSON.parse(String(searches[0]?.params.param))).toMatchObject({
      from_date: "2024-12-30",
      to_date: "2024-12-31",
      diary: "MOKN"
    });
    expect(JSON.parse(String(searches[3]?.params.param))).toMatchObject({
      from_date: "2025-01-01",
      to_date: "2025-01-02"
    });
  });

  it("splits an overflowing interval and fails clearly when one day still exceeds 250", async () => {
    const calls: Array<{ method: string; params: Record<string, unknown> }> = [];
    const items = Array.from({ length: 100 }, (_, index) => ({
      id: index,
      diary_name: index === 2 ? "KS" : "MOKN",
      diarie: `MOKN 2026/${String(index).padStart(5, "0")}`,
      title: "Anmälan om kyltorn",
      object_link: `?t=4&d=${index}&n=MOKN`
    }));
    const fetchMock = vi.fn<typeof fetch>(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { method: string; params: Record<string, unknown> };
      calls.push(request);
      if (request.method.endsWith(":Test")) return Response.json({ session_id: "session" });
      if (request.method.endsWith(":Search")) {
        const parameter = JSON.parse(String(request.params.param)) as { from_date: string; to_date: string };
        const overflowing = parameter.from_date === "2026-01-01" && parameter.to_date === "2026-01-02";
        return Response.json({ result: { result: JSON.stringify({ hits: overflowing ? 400 : 100 }) } });
      }
      if (request.method.endsWith(":ReadItems")) {
        return Response.json({ result: { result: JSON.stringify(items) } });
      }
      return Response.json({ result: { result: JSON.stringify({ status: "Pågående", dok_id: String(request.params.id) }) } });
    });

    const records = await collectVasterasRecords("https://example.test", {
      from: "2026-01-01",
      to: "2026-01-02",
      runId: "run"
    }, fetchMock);

    expect(records.length).toBeGreaterThan(0);
    expect(calls.filter((call) => call.method.endsWith(":Search")).length).toBeGreaterThan(6);
    expect(records.every((record) => record.externalId.startsWith("MOKN:4:"))).toBe(true);

    const oneDayMock = vi.fn<typeof fetch>(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { method: string };
      if (request.method.endsWith(":Test")) return Response.json({ session_id: "session" });
      if (request.method.endsWith(":Search")) return Response.json({ result: { result: JSON.stringify({ hits: 251 }) } });
      throw new Error("ReadItems ska inte anropas när en enskild dag överskrider gränsen");
    });
    await expect(collectVasterasRecords("https://example.test", {
      from: "2026-01-01",
      to: "2026-01-01",
      runId: "run"
    }, oneDayMock)).rejects.toThrow(/250/);
  });

  it("retries a transient session response and rejects a session without an id", async () => {
    let attempts = 0;
    const retryMock = vi.fn<typeof fetch>(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { method: string };
      attempts += 1;
      if (request.method.endsWith(":Test") && attempts === 1) return new Response("busy", { status: 503 });
      if (request.method.endsWith(":Test")) return Response.json({ session_id: "session" });
      return Response.json({ result: { result: JSON.stringify({ hits: 0 }) } });
    });
    await expect(collectVasterasRecords("https://example.test", {
      from: "2026-01-01",
      to: "2026-01-01",
      runId: "retry"
    }, retryMock)).resolves.toEqual([]);
    expect(attempts).toBe(5);

    const missingSessionMock = vi.fn<typeof fetch>(async () => Response.json({ result: { result: "ok" } }));
    await expect(collectVasterasRecords("https://example.test", {
      from: "2026-01-01",
      to: "2026-01-01",
      runId: "missing-session"
    }, missingSessionMock)).rejects.toThrow(/ingen session/);
  });
});
