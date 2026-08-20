import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { desc, eq, inArray } from "drizzle-orm";
import { ensureDatabaseReady, municipalities, scanRuns, sources, watches } from "@kyltornet/db";
import { AdminShell, DatabaseNotice } from "../../../components/admin-shell";
import { formatDate } from "../../../lib/display";
import { hasSession } from "../../../lib/auth";
import { loadRecordList } from "../../../lib/record-data";
import { RecordResultsClient } from "../../../components/record-results-client";
import { RunSourceButton } from "../../../components/run-source-button";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Kommunens ärenden | Kyltornet",
  description: "Hittade kyltornsärenden för vald kommun.",
  robots: { index: false, follow: false }
};

type PageProps = { params: Promise<{ municipalityId: string }> };

async function loadMunicipality(municipalityId: string) {
  try {
    const db = await ensureDatabaseReady();
    const [municipalityRows, sourceRows, recordData] = await Promise.all([
      db.select().from(municipalities).where(eq(municipalities.id, municipalityId)).limit(1),
      db.select({ source: sources, watch: watches }).from(sources).leftJoin(watches, eq(watches.sourceId, sources.id)).where(eq(sources.municipalityId, municipalityId)),
      loadRecordList({ municipalityId })
    ]);
    const sourceIds = sourceRows.map(({ source }) => source.id);
    const latestRuns = sourceIds.length
      ? await db.select().from(scanRuns).where(inArray(scanRuns.sourceId, sourceIds)).orderBy(desc(scanRuns.startedAt)).limit(1)
      : [];
    return { ok: true as const, municipality: municipalityRows[0] ?? null, sourceRows, recordData, latestRun: latestRuns[0] ?? null };
  } catch (error) {
    return { ok: false as const, error };
  }
}

export default async function MunicipalityPage({ params }: PageProps) {
  if (!(await hasSession(await cookies()))) redirect("/login");
  const { municipalityId } = await params;
  const databaseConfigured = Boolean(process.env.DATABASE_URL);
  const result = await loadMunicipality(municipalityId);
  if (!result.ok) {
    return <AdminShell backHref="/" backLabel="Alla kommuner"><DatabaseNotice configured={databaseConfigured} message={databaseConfigured && result.error instanceof Error ? result.error.message : undefined} /></AdminShell>;
  }
  if (!result.municipality) notFound();

  const { municipality, sourceRows, recordData, latestRun } = result;
  const source = sourceRows[0];
  const automated = Boolean(source && source.source.kind !== "unsupported");
  const highConfidenceCount = recordData.rows.filter((record) => record.confidence === "high").length;

  return (
    <AdminShell activeTab="selection" backHref="/" backLabel="Alla kommuner">
        <div className="detail-hero">
          <div>
            <p className="eyebrow">{municipality.county} · kommunvy</p>
            <h1>{municipality.name}</h1>
            <p className="lede">Alla kyltornsrelaterade poster som hittats i kommunens verifierade publika källor.</p>
          </div>
          <div className="municipality-actions">{automated && source?.source.enabled && <RunSourceButton sourceId={source.source.id} />}<div className="source-summary">
            <span className={`status-dot ${automated && source?.source.enabled ? "good" : ""}`} />
            <div><strong>{!automated ? "Manuell källa" : source?.source.enabled ? "Bevakning aktiv" : "Bevakning avstängd"}</strong><span>{automated && source?.watch ? `Var ${source.watch.intervalDays}:e dag` : "Ingen verifierad automatisk hämtning ännu"}</span></div>
          </div></div>
        </div>

        <section className="stats detail-stats">
          <div className="stat"><div className="stat-label">Hittade ärenden</div><div className="stat-value">{recordData.rows.length}</div></div>
          <div className="stat"><div className="stat-label">Tydliga träffar</div><div className="stat-value">{highConfidenceCount}</div></div>
          <div className="stat"><div className="stat-label">Senast verifierad</div><div className="stat-value stat-value-small">{latestRun?.finishedAt ? formatDate(latestRun.finishedAt, true) : "Inte körd"}</div></div>
        </section>
        <RecordResultsClient showMunicipality={false} initialRows={recordData.rows} initialCategories={recordData.categories} />
    </AdminShell>
  );
}
