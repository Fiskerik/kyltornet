import type { NormalizedRecord } from "@kyltornet/core";

type FetchLike = typeof fetch;

export type GeocodedLocation = {
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  geocodeStatus: "located" | "no_address" | "not_found" | "failed";
  geocodeProvider: string | null;
};

const streetPattern = /(gata(?:n)?|väg(?:en)?|allé|allen|gränd(?:en)?|torg(?:et)?|plan|kaj(?:en)?|stråk(?:et)?|stig(?:en)?|backe(?:n)?|terrass(?:en)?|park(?:en)?)(?:\s+\d|$)/i;
const propertyDesignationPattern = /\b[\p{L}-]+\s+\d+:\d+\b/iu;
const namedPlacePattern = /\b(IP|galleria(?:n)?|sjukhus(?:et)?|centrum|arena(?:n)?|skola(?:n)?|anläggning(?:en)?)\b/i;

function metadataAddress(metadata: Record<string, unknown>, depth = 0): string | null {
  for (const [key, value] of Object.entries(metadata)) {
    if (/address|adress|besöksadress|plats/i.test(key) && typeof value === "string" && value.trim()) return value.trim();
  }
  if (depth >= 2) return null;
  for (const value of Object.values(metadata)) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const nested = metadataAddress(value as Record<string, unknown>, depth + 1);
      if (nested) return nested;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === "object" && !Array.isArray(item)) {
          const nested = metadataAddress(item as Record<string, unknown>, depth + 1);
          if (nested) return nested;
        }
      }
    }
  }
  return null;
}

export function extractAddress(record: Pick<NormalizedRecord, "title" | "rawMetadata">): string | null {
  const explicit = metadataAddress(record.rawMetadata ?? {});
  if (explicit) return explicit;
  const segments = record.title.split(/[,;]|\s+-\s+/).map((value) => value.trim()).filter(Boolean);
  const candidates = segments.filter((value) => (/\d/.test(value) || namedPlacePattern.test(value)) && !/^\d{4}(?:-|\/)/.test(value));
  if (!candidates.length) return null;
  const score = (value: string) =>
    (streetPattern.test(value) ? 100 : 0)
    + (/\d/.test(value) ? 50 : 0)
    + (namedPlacePattern.test(value) ? 30 : 0)
    - (propertyDesignationPattern.test(value) ? 90 : 0);
  return candidates.sort((left, right) => score(right) - score(left) || right.length - left.length)[0] ?? null;
}

let lastGeocodeAt = 0;

async function throttle() {
  const delay = 1_050 - (Date.now() - lastGeocodeAt);
  if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
  lastGeocodeAt = Date.now();
}

export async function geocodeRecord(
  record: Pick<NormalizedRecord, "title" | "rawMetadata">,
  municipalityName: string,
  fetchFn: FetchLike = fetch,
  countyName = "Stockholms län"
): Promise<GeocodedLocation> {
  const address = extractAddress(record);
  if (!address) return { address: null, latitude: null, longitude: null, geocodeStatus: "no_address", geocodeProvider: null };
  if (process.env.GEOCODING_ENABLED === "false") {
    return { address, latitude: null, longitude: null, geocodeStatus: "not_found", geocodeProvider: null };
  }
  try {
    if (fetchFn === fetch) await throttle();
    const geocodeMunicipality = municipalityName === "Stockholms stad" ? "Stockholm" : municipalityName;
    const query = `${address}, ${geocodeMunicipality}, ${countyName}, Sverige`;
    const endpoint = new URL(process.env.GEOCODING_URL ?? "https://nominatim.openstreetmap.org/search");
    endpoint.searchParams.set("format", "jsonv2");
    endpoint.searchParams.set("limit", "1");
    endpoint.searchParams.set("countrycodes", "se");
    endpoint.searchParams.set("q", query);
    const response = await fetchFn(endpoint, {
      headers: {
        Accept: "application/json",
        "Accept-Language": "sv",
        "User-Agent": `Kyltornet/1.0 (${process.env.APP_BASE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "https://github.com/Fiskerik/kyltornet")})`
      },
      signal: AbortSignal.timeout(20_000),
      cache: "no-store"
    });
    if (!response.ok) throw new Error(`Geokodning svarade ${response.status}`);
    const rows = (await response.json()) as Array<{ lat?: string; lon?: string }>;
    const latitude = Number(rows[0]?.lat);
    const longitude = Number(rows[0]?.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return { address, latitude: null, longitude: null, geocodeStatus: "not_found", geocodeProvider: "nominatim" };
    }
    return { address, latitude, longitude, geocodeStatus: "located", geocodeProvider: "nominatim" };
  } catch {
    return { address, latitude: null, longitude: null, geocodeStatus: "failed", geocodeProvider: "nominatim" };
  }
}
