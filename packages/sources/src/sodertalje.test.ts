import { describe, expect, it, vi } from "vitest";
import { collectSodertaljeRecords } from "./sodertalje";

describe("collectSodertaljeRecords", () => {
  it("uses the public JSON-RPC search and maps documents", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { method: string };
      if (request.method.endsWith(":Test")) return Response.json({ result: { result: "ok" }, session_id: "session" });
      if (request.method.endsWith(":Search")) return Response.json({ result: { result: JSON.stringify({ hits: 1 }) } });
      if (request.method.endsWith(":ReadItems")) return Response.json({ result: { result: JSON.stringify([{ id: "1", title: "Anmälan om kyltorn", diarie: "20260001", diary_name: "MN", object_link: "?t=2&r=20260001&n=MN" }]) } });
      return Response.json({ result: { result: JSON.stringify({ value: JSON.stringify({ status: "Pågående", registered_date: "2026-08-01", documents: [{ id: "9", title: "Beslut", filename_b64: "dGVzdC5wZGY=" }] }) }) } });
    });
    const rows = await collectSodertaljeRecords("https://example.test", { from: "2026-01-01", to: "2026-08-20", runId: "run" }, fetchMock);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ municipalityId: "sodertalje", status: "Pågående", diaryNumber: "20260001" });
    expect(rows[0]?.documents[0]?.requestUrl).toContain("/download/document");
  });
});
