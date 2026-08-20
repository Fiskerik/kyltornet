import { describe, expect, it } from "vitest";
import { databaseDate } from "./persistence";

describe("databaseDate", () => {
  it("keeps a date and strips a time component", () => {
    expect(databaseDate("2026-08-20")).toBe("2026-08-20");
    expect(databaseDate("2026-08-20T14:30:00+02:00")).toBe("2026-08-20");
  });

  it("returns null for missing or malformed values", () => {
    expect(databaseDate(null)).toBeNull();
    expect(databaseDate("20 augusti 2026")).toBeNull();
  });
});
