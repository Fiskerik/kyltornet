import { describe, expect, it, vi } from "vitest";
import { extractAddress, geocodeRecord } from "./geocode";

describe("record geocoding", () => {
  it("prefers an explicit address from diary metadata", () => {
    expect(extractAddress({ title: "Anmälan kyltorn", rawMetadata: { address: "Testgatan 12" } })).toBe("Testgatan 12");
  });

  it("extracts an address-like title segment", () => {
    expect(extractAddress({ title: "Anmälan - Kyltorn - Västberga Allé 60, Asea 3", rawMetadata: {} })).toBe("Västberga Allé 60");
  });

  it("returns coordinates from the configured geocoder", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => Response.json([{ lat: "59.31", lon: "18.07" }]));
    const result = await geocodeRecord({ title: "Kyltorn, Testgatan 12", rawMetadata: {} }, "Stockholms stad", fetchMock);
    expect(result).toMatchObject({ latitude: 59.31, longitude: 18.07, geocodeStatus: "located" });
  });
});
