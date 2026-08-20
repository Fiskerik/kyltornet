import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { ensureDatabaseReady, municipalities, recordLocations, records } from "@kyltornet/db";
import { AdminShell, DatabaseNotice } from "../../components/admin-shell";
import { MapLoader } from "../../components/map-loader";
import { hasSession } from "../../lib/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Karta | Kyltornet", robots: { index: false, follow: false } };

export default async function MapPage() {
  if (!(await hasSession(await cookies()))) redirect("/login");
  let mapRecords: Array<{ id: string; municipalityId: string; municipalityName: string; diaryNumber: string | null; title: string; status: string | null; address: string | null; latitude: number | null; longitude: number | null; operationalStatus: string | null; archived: boolean }> | null = null;
  let loadError: unknown;
  try {
    const db = await ensureDatabaseReady();
    const rows = await db.select({ record: records, municipality: municipalities, location: recordLocations }).from(records).innerJoin(municipalities, eq(records.municipalityId, municipalities.id)).leftJoin(recordLocations, eq(recordLocations.recordId, records.id));
    mapRecords = rows.map(({ record, municipality, location }) => ({ id: record.id, municipalityId: municipality.id, municipalityName: municipality.name, diaryNumber: record.diaryNumber, title: record.title, status: record.status, address: location?.address ?? null, latitude: location?.latitude ?? null, longitude: location?.longitude ?? null, operationalStatus: location?.operationalStatus ?? null, archived: Boolean(record.archivedAt) }));
  } catch (error) {
    loadError = error;
  }
  if (!mapRecords) return <AdminShell activeTab="map"><DatabaseNotice configured={Boolean(process.env.DATABASE_URL)} message={loadError instanceof Error ? loadError.message : undefined} /></AdminShell>;
  return <AdminShell activeTab="map"><div className="section-heading"><p className="eyebrow">Geografisk överblick</p><h1>Karta</h1><p className="lede">Kyltornsärenden i Stockholms län, med kommungränser och statusfärgade markörer.</p></div><MapLoader records={mapRecords} /></AdminShell>;
}
