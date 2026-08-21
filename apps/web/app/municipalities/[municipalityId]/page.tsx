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
import { getMunicipalitySourceInfo } from "../../../lib/municipality-source-info";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Källans ärenden | Kyltornet",
  description: "Hittade kyltornsärenden för vald kommun eller myndighet.",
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
    return <AdminShell backHref="/" backLabel="Alla bevakningar"><DatabaseNotice configured={databaseConfigured} message={databaseConfigured && result.error instanceof Error ? result.error.message : undefined} /></AdminShell>;
  }
  if (!result.municipality) notFound();

  const { municipality, sourceRows, recordData, latestRun } = result;
  const source = sourceRows[0];
  const automated = Boolean(source && source.source.kind !== "unsupported");
  const sourceInfo = getMunicipalitySourceInfo(municipality.id);
  const sourceMode = sourceInfo?.mode ?? (automated ? "automatic" : "manual");
  const sourceModeLabel = sourceInfo?.modeLabel ?? (automated ? "Automatisk källa" : "Manuell källa");
  const highConfidenceCount = recordData.rows.filter((record) => record.confidence === "high").length;

  return (
    <AdminShell activeTab="selection" backHref="/" backLabel="Alla bevakningar">
        <div className="detail-hero">
          <div>
            <p className="eyebrow">{municipality.county} · källvy</p>
            <h1>{municipality.name}</h1>
            <p className="lede">Alla kyltornsrelaterade poster som hittats i källans verifierade publika material.</p>
          </div>
          <div className="municipality-actions">{automated && source?.source.enabled && <RunSourceButton sourceId={source.source.id} />}<div className="source-summary">
            <span className={`status-dot ${automated && source?.source.enabled ? "good" : ""}`} />
            <div><strong>{sourceMode === "automatic" && source?.source.enabled ? "Bevakning aktiv" : sourceModeLabel}</strong><span>{sourceMode === "automatic" && source?.watch ? `Var ${source.watch.intervalDays}:e dag` : "Ingen verifierad automatisk hämtning ännu"}</span></div>
          </div></div>
        </div>

        {sourceInfo && <section className="panel source-coverage-panel" aria-labelledby="source-coverage-heading">
          <div className="panel-heading">
            <div><h2 id="source-coverage-heading">Källans täckning</h2><p className="panel-note">Visar vad den officiella källan faktiskt täcker. En officiell webbplats innebär inte automatiskt att alla kyltornsärenden kan hämtas.</p></div>
            <span className={`coverage-badge coverage-${sourceMode}`}>{sourceModeLabel}</span>
          </div>
          <div className="source-coverage-grid">
            <div className="source-coverage-item source-coverage-link"><span className="stat-label">Officiell källa</span><a href={sourceInfo.officialUrl} target="_blank" rel="noreferrer">{sourceInfo.officialLabel} ↗</a></div>
            <div className="source-coverage-item"><span className="stat-label">Detta täcks</span><p>{sourceInfo.coverage}</p></div>
            <div className="source-coverage-item"><span className="stat-label">Begränsningar</span><ul>{sourceInfo.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}</ul></div>
            {sourceInfo.contact && <div className="source-coverage-item"><span className="stat-label">Registratorskontakt</span><a href={`mailto:${sourceInfo.contact.email}`}>{sourceInfo.contact.label}: {sourceInfo.contact.email}</a><p className="coverage-contact-note">Använd kontakten för att begära ut allmänna handlingar som inte syns i den publika sökningen.</p></div>}
          </div>
        </section>}

        <section className="stats detail-stats">
          <div className="stat"><div className="stat-label">Hittade ärenden</div><div className="stat-value">{recordData.rows.length}</div></div>
          <div className="stat"><div className="stat-label">Tydliga träffar</div><div className="stat-value">{highConfidenceCount}</div></div>
          <div className="stat"><div className="stat-label">Senast verifierad</div><div className="stat-value stat-value-small">{latestRun?.finishedAt ? formatDate(latestRun.finishedAt, true) : "Inte körd"}</div></div>
        </section>
        <RecordResultsClient showMunicipality={false} initialRows={recordData.rows} initialCategories={recordData.categories} initialKeywords={recordData.keywords} initialPreferences={recordData.resultPreferences} />
    </AdminShell>
  );
}
