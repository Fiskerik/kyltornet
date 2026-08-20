import { describe, expect, it, vi } from "vitest";
import { collectEskilstunaRecords } from "./eskilstuna";

const subjectToken = "{opaque-sbyn-token}";
const documentId = "{opaque-document-id}";
const embeddedSubjectAreas = `<script>AppRegistry.registerInitialState('12.diarium',{"subjectAreas":[{"id":"${subjectToken}","description":"SBYN","name":"Samhällbyggsnadsnämnden (Diarium)"}]});</script>`;

describe("collectEskilstunaRecords", () => {
  it("loads the SBYN token dynamically and searches documents only", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.hostname === "form.example") {
        return new Response(`<form></form>${embeddedSubjectAreas}`, { headers: { "content-type": "text/html" } });
      }
      if (url.pathname === "/publish/Publish/search") {
        expect(url.searchParams.get("subjects")).toBe(subjectToken);
        expect(url.searchParams.get("infoTypes")).toBe("document");
        expect(url.searchParams.get("searchText")).not.toBe("");
        return url.searchParams.get("searchText") === "kyltorn"
          ? Response.json([{ id: documentId, description: "Anmälan om kyltorn, Testgatan 2", finalizedSign: { date: "2026-08-12 10:00:00" }, owners: [{ type: "Case", name: "SBYN/2026:12" }] }])
          : Response.json([]);
      }
      if (url.pathname === "/publish/Publish/document") {
        expect(url.searchParams.get("id")).toBe(documentId);
        return Response.json({ id: documentId, description: "Anmälan om kyltorn, Testgatan 2", status: "Färdig", type: { name: "Anmälan" }, diary: { name: "Samhällsbyggnadsnämnden" }, owners: [{ type: "Case", name: "SBYN/2026:12" }], finalizedSign: { date: "2026-08-12 10:00:00" }, file: null });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const records = await collectEskilstunaRecords("https://form.example/search", { from: "2026-08-01", to: "2026-08-20", runId: "run" }, fetchMock, "https://lexproxy.example/publish/Publish/search");

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ municipalityId: "eskilstuna", diaryNumber: "SBYN/2026:12", status: "Färdig", classificationCode: "Samhällsbyggnadsnämnden" });
    expect(records[0]?.documents[0]).toMatchObject({ type: "Anmälan", externalId: documentId });
    expect(records[0]?.rawMetadata.coverageWarning).toContain("dokument-sökning");
    expect(records[0]?.rawMetadata.subjectArea).toBe("SBYN");
  });

  it("clamps a historical baseline to the source's 62-day visibility window", async () => {
    const searchFromDates: string[] = [];
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.hostname === "form.example") return new Response(embeddedSubjectAreas);
      if (url.pathname === "/publish/Publish/search") {
        searchFromDates.push(url.searchParams.get("fromDate") ?? "");
        return Response.json([]);
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    await collectEskilstunaRecords("https://form.example/search", { from: "2024-02-01", to: "2026-08-20", runId: "baseline" }, fetchMock, "https://lexproxy.example/publish/Publish/search");

    expect(searchFromDates.length).toBe(9);
    expect(new Set(searchFromDates)).toEqual(new Set(["2026-06-19", "2026-07-20", "2026-08-20"]));
  });

  it("keeps search metadata when the optional detail endpoint is unavailable", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.hostname === "form.example") return new Response(embeddedSubjectAreas);
      if (url.pathname === "/publish/Publish/search") {
        return url.searchParams.get("searchText") === "kyltorn"
          ? Response.json([{ id: documentId, description: "Anmälan om kyltorn, Testgatan 3", date: "2026-08-12", owners: [{ type: "Case", name: "SBYN/2026:13" }] }])
          : Response.json([]);
      }
      if (url.pathname === "/publish/Publish/document") return new Response("unavailable", { status: 503 });
      throw new Error(`Unexpected URL: ${url}`);
    });

    const records = await collectEskilstunaRecords("https://form.example/search", { from: "2026-08-01", to: "2026-08-20", runId: "run" }, fetchMock, "https://lexproxy.example/publish/Publish/search");

    expect(records).toHaveLength(1);
    expect(records[0]?.diaryNumber).toBe("SBYN/2026:13");
    expect(records[0]?.rawMetadata.detailWarning).toContain("sökresultatets metadata");
  });
});
