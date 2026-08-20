import { describe, expect, it } from "vitest";
import { contentHash } from "./hash";

const record = {
  externalId: "1",
  municipalityId: "stockholm",
  diaryNumber: "2026-1",
  title: "Anmälan av kyltorn",
  status: "Avslutat",
  registeredDate: "2026-01-01",
  classificationCode: "6.8.2",
  sourceUrl: "https://example.test",
  confidence: "high" as const,
  rawMetadata: {},
  documents: []
};

describe("contentHash", () => {
  it("is deterministic and changes when documents change", () => {
    expect(contentHash(record)).toBe(contentHash(record));
    expect(contentHash(record)).not.toBe(contentHash({
      ...record,
      documents: [{ externalId: "1", type: "Beslut", subtitle: null, status: "Upprättad", statusDate: "2026-02-01", requestUrl: "https://example.test/contact" }]
    }));
  });

  it("does not depend on the order in which documents are returned", () => {
    const first = {
      ...record,
      documents: [
        { externalId: "b", type: "Beslut", subtitle: null, status: "Upprättad", statusDate: "2026-02-02", requestUrl: "https://example.test/contact" },
        { externalId: "a", type: "Anmälan", subtitle: "Kyltorn", status: "Inkommen", statusDate: "2026-02-01", requestUrl: "https://example.test/contact" }
      ]
    };
    const second = { ...first, documents: [...first.documents].reverse() };
    expect(contentHash(first)).toBe(contentHash(second));
  });
});
