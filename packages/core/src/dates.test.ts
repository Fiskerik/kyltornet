import { describe, expect, it } from "vitest";
import { splitByCalendarYear } from "./dates";

describe("splitByCalendarYear", () => {
  it("splits a window that crosses New Year", () => {
    expect(splitByCalendarYear("2024-12-30", "2025-01-02")).toEqual([
      { from: "2024-12-30", to: "2024-12-31" },
      { from: "2025-01-01", to: "2025-01-02" }
    ]);
  });
});
