import { describe, expect, it } from "vitest";
import { shouldNotifyRecord } from "./notification";

const highConfidenceRecord = {
  confidence: "high" as const,
  registeredDate: "2024-02-01"
};

describe("shouldNotifyRecord", () => {
  it("keeps the historical baseline silent", () => {
    expect(shouldNotifyRecord({
      mode: "baseline",
      isNewRecord: true,
      contentChanged: false,
      record: highConfidenceRecord
    })).toBe(false);
  });

  it.each(["scheduled", "manual"] as const)("notifies a new high-confidence record in %s mode", (mode) => {
    expect(shouldNotifyRecord({
      mode,
      isNewRecord: true,
      contentChanged: false,
      record: highConfidenceRecord
    })).toBe(true);
  });

  it("does not notify an unchanged existing record", () => {
    expect(shouldNotifyRecord({
      mode: "scheduled",
      isNewRecord: false,
      contentChanged: false,
      record: highConfidenceRecord
    })).toBe(false);
  });

  it("does not notify a changed existing record in the MVP", () => {
    expect(shouldNotifyRecord({
      mode: "manual",
      isNewRecord: false,
      contentChanged: true,
      record: highConfidenceRecord
    })).toBe(false);
  });

  it("notifies a newly first-seen record even when its registered date is old", () => {
    expect(shouldNotifyRecord({
      mode: "scheduled",
      isNewRecord: true,
      contentChanged: false,
      record: { ...highConfidenceRecord, registeredDate: "2024-02-03" }
    })).toBe(true);
  });

  it("notifies a new explicit custom-keyword match even when it needs review", () => {
    expect(shouldNotifyRecord({
      mode: "scheduled",
      isNewRecord: true,
      contentChanged: false,
      hasConfiguredKeywordMatch: true,
      record: { confidence: "review", registeredDate: "2026-08-20" }
    })).toBe(true);
  });

  it("keeps a review-only default match out of the notification batch", () => {
    expect(shouldNotifyRecord({
      mode: "scheduled",
      isNewRecord: true,
      contentChanged: false,
      hasConfiguredKeywordMatch: false,
      record: { confidence: "review", registeredDate: "2026-08-20" }
    })).toBe(false);
  });
});
