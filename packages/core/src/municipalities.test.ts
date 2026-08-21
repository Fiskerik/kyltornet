import { describe, expect, it } from "vitest";
import { MONITORED_MUNICIPALITIES, NATIONAL_EXPANSION_MUNICIPALITIES, STOCKHOLM_COUNTY_MUNICIPALITIES } from "./types";

describe("monitored municipalities", () => {
  it("contains Stockholm plus verified central and national expansion municipalities without duplicate ids", () => {
    expect(STOCKHOLM_COUNTY_MUNICIPALITIES).toHaveLength(26);
    expect(NATIONAL_EXPANSION_MUNICIPALITIES.map(({ id }) => id)).toEqual(["boras", "halmstad", "lulea", "umea"]);
    expect(MONITORED_MUNICIPALITIES).toHaveLength(48);
    expect(new Set(MONITORED_MUNICIPALITIES.map((municipality) => municipality.id)).size).toBe(48);
    expect(new Set(MONITORED_MUNICIPALITIES.map((municipality) => municipality.county)).size).toBe(15);
  });

  it("includes the requested regional and national diary targets", () => {
    const ids = new Set(MONITORED_MUNICIPALITIES.map((municipality) => municipality.id));
    expect(["region-gavleborg", "region-uppsala", "goteborg", "molndal", "staffanstorp", "forshaga", "sunne", "malmo", "linkoping", "orebro", "helsingborg", "jonkoping", "lansstyrelserna"].every((id) => ids.has(id))).toBe(true);
  });
});
