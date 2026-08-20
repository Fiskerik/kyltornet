"use client";

import { useEffect, useMemo, useState } from "react";
import { CircleMarker, GeoJSON, MapContainer, Popup, TileLayer, useMap } from "react-leaflet";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { geoJSON as createGeoJsonLayer, type Layer } from "leaflet";
import "leaflet/dist/leaflet.css";
import type { MapRecord } from "./map-loader";
import { caseStatusKind, caseStatusLabel } from "../lib/display";

type BoundaryProperties = { id: string; name: string; color: string };
type MunicipalityOption = readonly [id: string, name: string];

const MONITORED_AREA_CENTER: [number, number] = [59.6, 17.05];
const MONITORED_AREA_ZOOM = 7;
const markerColors = { active: "#178a57", ongoing: "#e5a50a", closed: "#64748b", unknown: "#c84242" } as const;

function markerKind(record: MapRecord) {
  if (record.operationalStatus === "active") return "active";
  return caseStatusKind(record.status);
}

function hasLocatedAddress(record: MapRecord): record is MapRecord & { address: string; latitude: number; longitude: number } {
  return record.geocodeStatus === "located"
    && Boolean(record.address?.trim())
    && Number.isFinite(record.latitude)
    && Number.isFinite(record.longitude)
    && Math.abs(record.latitude ?? 0) <= 90
    && Math.abs(record.longitude ?? 0) <= 180;
}

function MapViewport({ boundaries, selectedBoundary, resetToken }: { boundaries: FeatureCollection<Geometry, BoundaryProperties> | null; selectedBoundary: Feature<Geometry, BoundaryProperties> | null; resetToken: number }) {
  const map = useMap();

  useEffect(() => {
    if (selectedBoundary) {
      const bounds = createGeoJsonLayer(selectedBoundary).getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds, { animate: true, maxZoom: 11, padding: [28, 28] });
        return;
      }
    }
    if (boundaries?.features.length) {
      const bounds = createGeoJsonLayer(boundaries).getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds, { animate: true, maxZoom: 9, padding: [28, 28] });
        return;
      }
    }
    map.flyTo(MONITORED_AREA_CENTER, MONITORED_AREA_ZOOM, { animate: true, duration: 0.45 });
  }, [boundaries, map, resetToken, selectedBoundary]);

  return null;
}

export function MapClient({ records }: { records: MapRecord[] }) {
  const [boundaries, setBoundaries] = useState<FeatureCollection<Geometry, BoundaryProperties> | null>(null);
  const [municipality, setMunicipality] = useState("all");
  const [status, setStatus] = useState("all");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [resetToken, setResetToken] = useState(0);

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
    for (const feature of boundaries?.features ?? []) options.set(feature.properties.id, feature.properties.name);
    for (const record of records) options.set(record.municipalityId, record.municipalityName);
    return [...options.entries()].sort((left, right) => left[1].localeCompare(right[1], "sv"));
  }, [boundaries, records]);

  const selectedBoundary = useMemo(
    () => municipality === "all" ? null : boundaries?.features.find((feature) => feature.properties.id === municipality) ?? null,
    [boundaries, municipality]
  );
  const selected = records.filter((record) =>
    (includeArchived || !record.archived)
    && (municipality === "all" || record.municipalityId === municipality)
    && (status === "all" || markerKind(record) === status)
  );
  const located = selected.filter(hasLocatedAddress);
  const unlocated = selected.filter((record) => !hasLocatedAddress(record));

  function selectMunicipality(id: string) {
    setMunicipality((current) => current === id ? "all" : id);
  }

  function resetCountyView() {
    setMunicipality("all");
    setResetToken((current) => current + 1);
  }

  function onEachFeature(feature: Feature<Geometry, BoundaryProperties>, layer: Layer) {
    const selectedFeature = feature.properties.id === municipality;
    layer.bindTooltip(`${feature.properties.name}${selectedFeature ? " – klicka för att återställa" : ""}`, { sticky: true });
    layer.on("click", () => selectMunicipality(feature.properties.id));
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
        <MapContainer center={MONITORED_AREA_CENTER} zoom={MONITORED_AREA_ZOOM} minZoom={6} scrollWheelZoom className="leaflet-map">
          <MapViewport boundaries={boundaries} selectedBoundary={selectedBoundary} resetToken={resetToken} />
          <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          {boundaries && <GeoJSON
            key={`${municipality}-${boundaries.features.length}`}
            data={boundaries}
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
            onEachFeature={onEachFeature}
          />}
          {located.map((record) => {
            const kind = markerKind(record);
            const statusLabel = record.operationalStatus === "active" ? "Aktivt kyltorn" : caseStatusLabel(record.status);
            return <CircleMarker
              key={record.id}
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
        {unlocated.length > 0 && <details>
          <summary>{unlocated.length} utan geokodad adress</summary>
          <ul>{unlocated.slice(0, 20).map((record) => <li key={record.id}><a href={`/records/${record.id}`}>{record.diaryNumber ?? record.title}</a></li>)}</ul>
        </details>}
        <small>Kommungränser: SCB, CC0. Kartdata: OpenStreetMap. Adresser hämtas från kommunernas publicerade ärenden och geokodas till ungefärliga positioner.</small>
      </aside>
    </section>
  </>;
}
