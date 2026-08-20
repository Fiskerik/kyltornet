import { describe, expect, it } from "vitest";
import { contentHash } from "./hash";

describe("contentHash", () => {
  it("is deterministic for the same normalized record", () => {
    const record = { externalId: "1", municipalityId: "stockholm", diaryNumber: "2026-1", title: "Kyltorn", status: "Avslutat", registeredDate: "2026-01-01", classificationCode: "6.8.2", sourceUrl: "https://example.test", confidence: "high" as const, rawMetadata: {} };
    expect(contentHash(record)).toBe(contentHash(record));
  });
});
