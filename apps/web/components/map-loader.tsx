"use client";

import dynamic from "next/dynamic";

const MapClient = dynamic(() => import("./map-client").then((module) => module.MapClient), { ssr: false, loading: () => <div className="map-loading">Laddar karta…</div> });

export type MapRecord = {
  id: string;
  municipalityId: string;
  municipalityName: string;
  diaryNumber: string | null;
  title: string;
  registeredDate: string | null;
  status: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  geocodeStatus: string | null;
  operationalStatus: string | null;
  archived: boolean;
};

export function MapLoader({ records }: { records: MapRecord[] }) {
  return <MapClient records={records} />;
}
