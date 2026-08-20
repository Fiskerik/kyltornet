import { describe, expect, it, vi } from "vitest";
import { extractAddress, geocodeRecord } from "./geocode";

describe("record geocoding", () => {
  it("prefers an explicit address from diary metadata", () => {
    expect(extractAddress({ title: "Anmälan kyltorn", rawMetadata: { address: "Testgatan 12" } })).toBe("Testgatan 12");
  });

  it("extracts an address-like title segment", () => {
    expect(extractAddress({ title: "Anmälan - Kyltorn - Västberga Allé 60, Asea 3", rawMetadata: {} })).toBe("Västberga Allé 60");
  });

  it("prefers a street address over a property designation", () => {
    expect(extractAddress({ title: "Kyltorn - Målkruvan 24, Gubbängen 1:1", rawMetadata: {} })).toBe("Målkruvan 24");
  });

  it("accepts a published named facility when no street number exists", () => {
    expect(extractAddress({ title: "Miljösanktionsavgift - Kyltorn - Stora Mossens IP", rawMetadata: {} })).toBe("Stora Mossens IP");
  });

  it("finds an address nested in published metadata", () => {
    expect(extractAddress({ title: "Anmälan kyltorn", rawMetadata: { location: { besöksadress: "Testvägen 7" } } })).toBe("Testvägen 7");
  });

  it("returns coordinates from the configured geocoder", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => Response.json([{ lat: "59.31", lon: "18.07" }]));
    const result = await geocodeRecord({ title: "Kyltorn, Testgatan 12", rawMetadata: {} }, "Stockholms stad", fetchMock);
    expect(result).toMatchObject({ latitude: 59.31, longitude: 18.07, geocodeStatus: "located" });
  });

  it("uses the municipality's county outside Stockholm", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => Response.json([{ lat: "60.67", lon: "17.14" }]));
    await geocodeRecord({ title: "Kyltorn, Testgatan 12", rawMetadata: {} }, "Gävle", fetchMock, "Gävleborgs län");
    const requested = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(requested.searchParams.get("q")).toContain("Gävle, Gävleborgs län, Sverige");
  });
});
