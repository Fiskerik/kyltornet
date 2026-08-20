"use client";

import { useEffect, useMemo, useState } from "react";
import { CircleMarker, GeoJSON, MapContainer, Popup, TileLayer } from "react-leaflet";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import type { Layer } from "leaflet";
import "leaflet/dist/leaflet.css";
import type { MapRecord } from "./map-loader";
import { caseStatusKind, caseStatusLabel } from "../lib/display";

type BoundaryProperties = { id: string; name: string; color: string };

function markerKind(record: MapRecord) {
  if (record.operationalStatus === "active") return "active";
  return caseStatusKind(record.status);
}

const markerColors = { active: "#178a57", ongoing: "#e5a50a", closed: "#64748b", unknown: "#c84242" } as const;

export function MapClient({ records }: { records: MapRecord[] }) {
  const [boundaries, setBoundaries] = useState<FeatureCollection<Geometry, BoundaryProperties> | null>(null);
  const [municipality, setMunicipality] = useState("all");
  const [status, setStatus] = useState("all");
  const [includeArchived, setIncludeArchived] = useState(false);
  useEffect(() => { fetch("/stockholm-municipalities.geojson").then((response) => response.json()).then(setBoundaries).catch(() => setBoundaries(null)); }, []);
  const municipalities = useMemo(() => [...new Map(records.map((record) => [record.municipalityId, record.municipalityName])).entries()].sort((a, b) => a[1].localeCompare(b[1], "sv")), [records]);
  const selected = records.filter((record) => (includeArchived || !record.archived) && (municipality === "all" || record.municipalityId === municipality) && (status === "all" || markerKind(record) === status));
  const located = selected.filter((record): record is MapRecord & { latitude: number; longitude: number } => Number.isFinite(record.latitude) && Number.isFinite(record.longitude));
  const unlocated = selected.filter((record) => !Number.isFinite(record.latitude) || !Number.isFinite(record.longitude));
  const visibleBoundaries = boundaries ? { ...boundaries, features: boundaries.features.filter((feature) => municipality === "all" || feature.properties.id === municipality) } : null;
  function onEachFeature(feature: Feature<Geometry, BoundaryProperties>, layer: Layer) {
    layer.bindTooltip(feature.properties.name, { sticky: true });
    layer.on("click", () => setMunicipality(feature.properties.id));
  }
  return <>
    <section className="panel map-filter-panel"><div className="filter-grid map-filters"><label className="field"><span>Kommun</span><select className="select select-wide" value={municipality} onChange={(event) => setMunicipality(event.target.value)}><option value="all">Hela Stockholms län</option>{municipalities.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label><label className="field"><span>Kartstatus</span><select className="select select-wide" value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">Alla</option><option value="active">Aktiva kyltorn</option><option value="ongoing">Pågående ärenden</option><option value="closed">Avslutade ärenden</option><option value="unknown">Oklar status</option></select></label><label className="active-tower-toggle map-archive-toggle"><input type="checkbox" checked={includeArchived} onChange={(event) => setIncludeArchived(event.target.checked)} /> Visa arkiverade</label></div></section>
    <section className="map-layout"><div className="map-frame"><MapContainer center={[59.38, 18.05]} zoom={8} minZoom={7} scrollWheelZoom className="leaflet-map"><TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />{visibleBoundaries && <GeoJSON key={`${municipality}-${visibleBoundaries.features.length}`} data={visibleBoundaries} style={(feature) => ({ color: feature?.properties.color ?? "#467a67", fillColor: feature?.properties.color ?? "#467a67", fillOpacity: .09, weight: 2 })} onEachFeature={onEachFeature} />}{located.map((record) => { const kind = markerKind(record); return <CircleMarker key={record.id} center={[record.latitude, record.longitude]} radius={8} pathOptions={{ color: "#fff", weight: 2, fillColor: markerColors[kind], fillOpacity: .95 }}><Popup><div className="map-popup"><strong>{record.diaryNumber ?? "Diarienummer saknas"}</strong><span>{record.municipalityName}</span><p>{record.title}</p><span>{record.operationalStatus === "active" ? "Aktivt kyltorn" : caseStatusLabel(record.status)}</span>{record.address && <small>{record.address} · ungefärlig position</small>}<a href={`/records/${record.id}`}>Öppna ärendet →</a></div></Popup></CircleMarker>; })}</MapContainer></div><aside className="map-sidebar"><h2>Teckenförklaring</h2><div className="map-legend"><span><i style={{ background: markerColors.active }} />Aktivt kyltorn</span><span><i style={{ background: markerColors.ongoing }} />Pågående ärende</span><span><i style={{ background: markerColors.closed }} />Avslutat ärende</span><span><i style={{ background: markerColors.unknown }} />Oklar status</span></div><p>{located.length} ärenden visas på kartan.</p>{unlocated.length > 0 && <details><summary>{unlocated.length} utan säker position</summary><ul>{unlocated.slice(0, 20).map((record) => <li key={record.id}><a href={`/records/${record.id}`}>{record.diaryNumber ?? record.title}</a></li>)}</ul></details>}<small>Kommungränser: SCB, CC0. Kartdata: OpenStreetMap. Geokodade positioner kan vara ungefärliga.</small></aside></section>
  </>;
}
