import { describe, expect, it, vi } from "vitest";
import { collectHuddingeRecords } from "./huddinge";

const searchPage = `<form><input type="hidden" name="__VIEWSTATE" value="state"><input type="hidden" name="__EVENTVALIDATION" value="validation"></form>`;

describe("collectHuddingeRecords", () => {
  it("posts Web Forms search and enriches cases with status and documents", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.includes("search.aspx") && init?.method !== "POST") return new Response(searchPage, { headers: { "set-cookie": "ASP.NET_SessionId=test; Path=/" } });
      if (url.includes("search.aspx") && init?.method === "POST") {
        const body = String(init.body);
        return new Response(body.includes("kyltorn") ? `<a href="case.aspx?diaryref=44&amp;caseref=123">BTN-2026/1</a>` : "");
      }
      return new Response(`<span id="lblCaseDno">BTN-2026/1</span><span id="lblCaseSubject">Anmälan om kyltorn, Testgatan 1</span><table><tr><td class="tdGuide">Ärendestatus</td><td class="tdText">Pågående</td></tr><tr><td class="tdGuide">Reg.datum</td><td class="tdText">2026-08-01</td></tr><tr><td><a href="Document.aspx?diaryref=44&amp;caseref=123&amp;docuref=9">1</a></td><td>2026-08-02</td><td>Anmälan</td></tr></table>`);
    });
    const records = await collectHuddingeRecords("https://example.test/", { from: "2026-01-01", to: "2026-08-20", runId: "run" }, fetchMock);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ municipalityId: "huddinge", status: "Pågående", diaryNumber: "BTN-2026/1" });
    expect(records[0]?.documents[0]).toMatchObject({ externalId: "9", type: "Anmälan" });
  });
});
