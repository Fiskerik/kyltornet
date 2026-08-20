import { describe, expect, it } from "vitest";
import { MONITORED_MUNICIPALITIES, STOCKHOLM_COUNTY_MUNICIPALITIES } from "./types";

describe("monitored municipalities", () => {
  it("contains the 26 Stockholm municipalities plus five verified expansion municipalities without duplicate ids", () => {
    expect(STOCKHOLM_COUNTY_MUNICIPALITIES).toHaveLength(26);
    expect(MONITORED_MUNICIPALITIES).toHaveLength(31);
    expect(new Set(MONITORED_MUNICIPALITIES.map((municipality) => municipality.id)).size).toBe(31);
    expect(new Set(MONITORED_MUNICIPALITIES.map((municipality) => municipality.county)).size).toBe(6);
  });
});
