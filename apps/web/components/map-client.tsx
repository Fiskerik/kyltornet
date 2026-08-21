"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleMarker, GeoJSON, MapContainer, Pane, Popup, TileLayer, useMap } from "react-leaflet";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { geoJSON as createGeoJsonLayer, latLngBounds, type Layer } from "leaflet";
import type { CircleMarker as LeafletCircleMarker } from "leaflet";
import "leaflet/dist/leaflet.css";
import { MONITORED_MUNICIPALITIES } from "@kyltornet/core";
import type { MapRecord } from "./map-loader";
import { caseStatusKind, caseStatusLabel } from "../lib/display";

type BoundaryProperties = { id: string; name: string; color: string };
type MunicipalityOption = readonly [id: string, name: string];

// The bundled boundary layer covers Stockholm County and the first expansion
// municipalities. National bounds keep the view useful for newer sources that
// do not have imported boundary geometry yet.
const MONITORED_AREA_CENTER: [number, number] = [61.1, 17.4];
const MONITORED_AREA_ZOOM = 5;
const NATIONAL_AREA_BOUNDS: [[number, number], [number, number]] = [[55.1, 10.5], [67.9, 24.7]];
const markerColors = { active: "#178a57", ongoing: "#e5a50a", closed: "#64748b", unknown: "#c84242" } as const;

function markerKind(record: MapRecord) {
  if (record.operationalStatus === "active") return "active";
  return caseStatusKind(record.status);
}

function markerRank(record: MapRecord) {
  const kind = markerKind(record);
  return kind === "active" ? 0 : kind === "ongoing" ? 1 : kind === "closed" ? 2 : 3;
}

function displayDate(value: string | null) {
  if (!value) return "Datum saknas";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("sv-SE");
}

type LocatedMapRecord = MapRecord & { address: string; latitude: number; longitude: number };

function hasLocatedAddress(record: MapRecord): boolean {
  return record.geocodeStatus === "located"
    && Boolean(record.address?.trim())
    && Number.isFinite(record.latitude)
    && Number.isFinite(record.longitude)
    && Math.abs(record.latitude ?? 0) <= 90
    && Math.abs(record.longitude ?? 0) <= 180;
}

function MapViewport({ boundaries, selectedBoundary, selectedRecords, municipality, resetToken }: { boundaries: FeatureCollection<Geometry, BoundaryProperties> | null; selectedBoundary: Feature<Geometry, BoundaryProperties> | null; selectedRecords: LocatedMapRecord[]; municipality: string; resetToken: number }) {
  const map = useMap();

  useEffect(() => {
    if (selectedBoundary) {
      const bounds = createGeoJsonLayer(selectedBoundary).getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds, { animate: true, maxZoom: 11, padding: [28, 28] });
        return;
      }
    }
    // For a municipality without imported boundary geometry, use its located
    // records. This keeps remote municipalities usable without inventing
    // approximate boundary data.
    if (municipality !== "all" && selectedRecords.length > 0) {
      const bounds = latLngBounds(selectedRecords.map((record) => [record.latitude, record.longitude] as [number, number]));
      if (bounds.isValid()) {
        map.fitBounds(bounds, { animate: true, maxZoom: 12, padding: [28, 28] });
        return;
      }
    }
    // Start with all of Sweden, then extend with any loaded boundary and
    // located record. The fixed envelope makes the whole monitored area
    // visible even before every source has produced a record.
    const bounds = latLngBounds(NATIONAL_AREA_BOUNDS);
    for (const feature of boundaries?.features ?? []) bounds.extend(createGeoJsonLayer(feature).getBounds());
    for (const record of selectedRecords) bounds.extend([record.latitude, record.longitude]);
    if (bounds.isValid()) {
      map.fitBounds(bounds, { animate: true, maxZoom: 7, padding: [28, 28] });
      return;
    }
    map.flyTo(MONITORED_AREA_CENTER, MONITORED_AREA_ZOOM, { animate: true, duration: 0.45 });
  }, [boundaries, map, municipality, resetToken, selectedBoundary, selectedRecords]);

  return null;
}

function MarkerLayer({
  records,
  focusedId
}: {
  records: LocatedMapRecord[];
  focusedId: string | null;
}) {
  const map = useMap();
  const markerRefs = useRef(new Map<string, LeafletCircleMarker>());

  useEffect(() => {
    if (!focusedId) return;
    const marker = markerRefs.current.get(focusedId);
    if (!marker) return;
    const latLng = marker.getLatLng();
    map.setView(latLng, Math.max(map.getZoom(), 12), { animate: true });
    marker.openPopup();
  }, [focusedId, map]);

  return <>
    {records.map((record) => {
      const kind = markerKind(record);
      const statusLabel = record.operationalStatus === "active" ? "Aktivt kyltorn" : caseStatusLabel(record.status);
      return <CircleMarker
        key={record.id}
        pane="municipality-markers"
        bubblingMouseEvents={false}
        ref={(marker) => {
          if (marker) markerRefs.current.set(record.id, marker);
          else markerRefs.current.delete(record.id);
        }}
        center={[record.latitude, record.longitude]}
        radius={8}
        pathOptions={{ color: "#fff", weight: 2, fillColor: markerColors[kind], fillOpacity: 0.95 }}
      >
        <Popup>
          <div className="map-popup">
            <strong>{record.title}</strong>
            <span><b>Kommun:</b> {record.municipalityName}</span>
            <span><b>Diarienummer:</b> {record.diaryNumber ?? "Saknas"}</span>
            <span><b>Status:</b> {statusLabel}</span>
            <small><b>Adress:</b> {record.address}<br />Positionen är ungefärlig.</small>
            <a href={`/records/${record.id}`}>Öppna ärendedetaljer →</a>
          </div>
        </Popup>
      </CircleMarker>;
    })}
  </>;
}

export function MapClient({ records }: { records: MapRecord[] }) {
  const router = useRouter();
  const [boundaries, setBoundaries] = useState<FeatureCollection<Geometry, BoundaryProperties> | null>(null);
  const [municipality, setMunicipality] = useState("all");
  const [status, setStatus] = useState("all");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [resetToken, setResetToken] = useState(0);
  const [focusedId, setFocusedId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/stockholm-municipalities.geojson", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`Kommungränser svarade ${response.status}`);
        return response.json() as Promise<FeatureCollection<Geometry, BoundaryProperties>>;
      })
      .then(setBoundaries)
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === "AbortError")) setBoundaries(null);
      });
    return () => controller.abort();
  }, []);

  const municipalities = useMemo<MunicipalityOption[]>(() => {
    const options = new Map<string, string>();
    for (const municipality of MONITORED_MUNICIPALITIES) options.set(municipality.id, municipality.name);
    for (const feature of boundaries?.features ?? []) options.set(feature.properties.id, feature.properties.name);
    for (const record of records) options.set(record.municipalityId, record.municipalityName);
    return [...options.entries()].sort((left, right) => left[1].localeCompare(right[1], "sv"));
  }, [boundaries, records]);

  const selectedBoundary = useMemo(
    () => municipality === "all" ? null : boundaries?.features.find((feature) => feature.properties.id === municipality) ?? null,
    [boundaries, municipality]
  );
  const selected = useMemo(() => records.filter((record) =>
    (includeArchived || !record.archived)
    && (municipality === "all" || record.municipalityId === municipality)
    && (status === "all" || markerKind(record) === status)
  ), [includeArchived, municipality, records, status]);
  const sortedSelected = useMemo(() => [...selected].sort((left, right) => {
    const rankDifference = markerRank(left) - markerRank(right);
    if (rankDifference) return rankDifference;
    const rightDate = right.registeredDate ?? "";
    const leftDate = left.registeredDate ?? "";
    return rightDate.localeCompare(leftDate);
  }), [selected]);
  const located = useMemo(() => selected.filter((record): record is LocatedMapRecord => hasLocatedAddress(record)), [selected]);
  const unlocated = useMemo(() => selected.filter((record) => !hasLocatedAddress(record)), [selected]);
  const selectedLocated = useMemo(() => located.filter((record) => municipality === "all" || record.municipalityId === municipality), [located, municipality]);

  function resetCountyView() {
    setMunicipality("all");
    setResetToken((current) => current + 1);
  }

  const focusRecord = (record: MapRecord) => {
    if (hasLocatedAddress(record)) {
      setFocusedId(record.id);
      return;
    }
    router.push(`/records/${record.id}`);
  };

  function onEachFeature(feature: Feature<Geometry, BoundaryProperties>, layer: Layer) {
    const selectedFeature = feature.properties.id === municipality;
    layer.bindTooltip(`${feature.properties.name}${selectedFeature ? " – klicka för att återställa" : ""}`, { sticky: true });
    layer.on("click", () => {
      setMunicipality((current) => current === feature.properties.id ? "all" : feature.properties.id);
    });
  }

  return <>
    <section className="panel map-filter-panel">
      <div className="filter-grid map-filters">
        <label className="field">
          <span>Kommun</span>
          <select className="select select-wide" value={municipality} onChange={(event) => setMunicipality(event.target.value)}>
            <option value="all">Hela bevakningsområdet</option>
            {municipalities.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Kartstatus</span>
          <select className="select select-wide" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="all">Alla</option>
            <option value="active">Aktiva kyltorn</option>
            <option value="ongoing">Pågående ärenden</option>
            <option value="closed">Avslutade ärenden</option>
            <option value="unknown">Oklar status</option>
          </select>
        </label>
        <div className="municipality-actions">
          <label className="active-tower-toggle map-archive-toggle">
            <input type="checkbox" checked={includeArchived} onChange={(event) => setIncludeArchived(event.target.checked)} /> Visa arkiverade
          </label>
          <button className="button button-secondary button-small" type="button" onClick={resetCountyView}>
            Visa hela området
          </button>
        </div>
      </div>
    </section>
    <section className="map-layout">
      <div className="map-frame">
        <MapContainer center={MONITORED_AREA_CENTER} zoom={MONITORED_AREA_ZOOM} minZoom={4} scrollWheelZoom className="leaflet-map">
          <MapViewport boundaries={boundaries} selectedBoundary={selectedBoundary} selectedRecords={selectedLocated} municipality={municipality} resetToken={resetToken} />
          <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          {boundaries && <Pane name="municipality-boundaries" style={{ zIndex: 350 }}>
            <GeoJSON
            key={`${municipality}-${boundaries.features.length}`}
            data={boundaries}
            bubblingMouseEvents={false}
            style={(feature) => {
              const selectedFeature = feature?.properties.id === municipality;
              const anotherSelected = municipality !== "all" && !selectedFeature;
              return {
                color: feature?.properties.color ?? "#467a67",
                fillColor: feature?.properties.color ?? "#467a67",
                fillOpacity: selectedFeature ? 0.22 : anotherSelected ? 0.035 : 0.09,
                opacity: anotherSelected ? 0.48 : 1,
                weight: selectedFeature ? 4 : 2
              };
            }}
            pathOptions={{ pane: "municipality-boundaries", interactive: true }}
            onEachFeature={onEachFeature}
            />
          </Pane>}
          <Pane name="municipality-markers" style={{ zIndex: 460 }}>
            <MarkerLayer records={located} focusedId={focusedId} />
          </Pane>
        </MapContainer>
      </div>
      <aside className="map-sidebar">
        <h2>Teckenförklaring</h2>
        <div className="map-legend">
          <span><i style={{ background: markerColors.active }} />Aktivt kyltorn</span>
          <span><i style={{ background: markerColors.ongoing }} />Pågående ärende</span>
          <span><i style={{ background: markerColors.closed }} />Avslutat ärende</span>
          <span><i style={{ background: markerColors.unknown }} />Oklar status</span>
        </div>
        {municipality !== "all" && <button className="button button-secondary button-small" type="button" onClick={resetCountyView}>← Till hela bevakningsområdet</button>}
        <p>{located.length} ärenden med publicerad adress visas på kartan.</p>
        <div className="map-case-list" aria-label={municipality === "all" ? "Ärenden i bevakningsområdet" : `Ärenden i ${municipalities.find(([id]) => id === municipality)?.[1] ?? "vald kommun"}`}>
          <div className="map-case-list-heading">
            <h3>{municipality === "all" ? "Ärenden" : municipalities.find(([id]) => id === municipality)?.[1] ?? "Vald kommun"}</h3>
            <span>{sortedSelected.length}</span>
          </div>
          {sortedSelected.length === 0 && <p className="map-empty">Inga ärenden matchar urvalet.</p>}
          {sortedSelected.length > 0 && <ul>
            {sortedSelected.map((record) => {
              const kind = markerKind(record);
              const isLocated = hasLocatedAddress(record);
              const statusLabel = record.operationalStatus === "active" ? "Aktivt kyltorn" : caseStatusLabel(record.status);
              return <li key={record.id} className={focusedId === record.id ? "is-focused" : undefined}>
                <button type="button" className="map-case-select" onClick={() => focusRecord(record)}>
                  <span className="map-case-status" style={{ background: markerColors[kind] }} aria-label={statusLabel} />
                  <span className="map-case-content">
                    <strong>{record.diaryNumber ?? "Utan diarienummer"}</strong>
                    <span className="map-case-title">{record.title}</span>
                    <small>{statusLabel} · {record.address ?? "Adress saknas"} · {displayDate(record.registeredDate)}</small>
                  </span>
                  <span className="map-case-action">{isLocated ? "Visa" : "Öppna"} →</span>
                </button>
                <a className="map-case-direct-link" href={`/records/${record.id}`}>Ärendedetaljer</a>
              </li>;
            })}
          </ul>}
        </div>
        {unlocated.length > 0 && <details>
          <summary>{unlocated.length} utan geokodad adress</summary>
          <ul>{unlocated.slice(0, 20).map((record) => <li key={record.id}><a href={`/records/${record.id}`}>{record.diaryNumber ?? record.title}</a></li>)}</ul>
        </details>}
        <small>Kommungränser: SCB, CC0 (för kommuner där geometri har importerats). Övriga kommuners geokodade ärenden visas ändå. Kartdata: OpenStreetMap. Adresser hämtas från kommunernas publicerade ärenden och geokodas till ungefärliga positioner.</small>
      </aside>
    </section>
  </>;
}
