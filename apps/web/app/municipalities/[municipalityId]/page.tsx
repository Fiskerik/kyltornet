import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { desc, eq, inArray } from "drizzle-orm";
import { ensureDatabaseReady, municipalities, records, scanRuns, sources, watches } from "@kyltornet/db";
import { AdminShell, DatabaseNotice } from "../../../components/admin-shell";
import { confidenceLabel, formatDate } from "../../../lib/display";
import { hasSession } from "../../../lib/auth";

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
    const [municipalityRows, sourceRows, recordRows] = await Promise.all([
      db.select().from(municipalities).where(eq(municipalities.id, municipalityId)).limit(1),
      db.select({ source: sources, watch: watches }).from(sources).leftJoin(watches, eq(watches.sourceId, sources.id)).where(eq(sources.municipalityId, municipalityId)),
      db.select().from(records).where(eq(records.municipalityId, municipalityId)).orderBy(desc(records.registeredDate), desc(records.firstSeenAt))
    ]);
    const sourceIds = sourceRows.map(({ source }) => source.id);
    const latestRuns = sourceIds.length
      ? await db.select().from(scanRuns).where(inArray(scanRuns.sourceId, sourceIds)).orderBy(desc(scanRuns.startedAt)).limit(1)
      : [];
    return { ok: true as const, municipality: municipalityRows[0] ?? null, sourceRows, recordRows, latestRun: latestRuns[0] ?? null };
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

  const { municipality, sourceRows, recordRows, latestRun } = result;
  const source = sourceRows[0];
  const automated = Boolean(source && source.source.kind !== "unsupported");
  const highConfidenceCount = recordRows.filter((record) => record.confidence === "high").length;
  const lastSeenAt = recordRows.reduce<Date | null>((latest, record) => !latest || record.lastSeenAt > latest ? record.lastSeenAt : latest, null);

  return (
    <AdminShell backHref="/" backLabel="Alla kommuner">
        <div className="detail-hero">
          <div>
            <p className="eyebrow">{municipality.county} · kommunvy</p>
            <h1>{municipality.name}</h1>
            <p className="lede">Alla kyltornsrelaterade poster som hittats i kommunens verifierade publika källor.</p>
          </div>
          <div className="source-summary">
            <span className={`status-dot ${automated && source?.source.enabled ? "good" : ""}`} />
            <div><strong>{!automated ? "Manuell källa" : source?.source.enabled ? "Bevakning aktiv" : "Bevakning avstängd"}</strong><span>{automated && source?.watch ? `Var ${source.watch.intervalDays}:e dag` : "Ingen verifierad automatisk hämtning ännu"}</span></div>
          </div>
        </div>

        <section className="stats detail-stats">
          <div className="stat"><div className="stat-label">Hittade ärenden</div><div className="stat-value">{recordRows.length}</div></div>
          <div className="stat"><div className="stat-label">Tydliga träffar</div><div className="stat-value">{highConfidenceCount}</div></div>
          <div className="stat"><div className="stat-label">Senast verifierad</div><div className="stat-value stat-value-small">{latestRun?.finishedAt ? formatDate(latestRun.finishedAt, true) : lastSeenAt ? formatDate(lastSeenAt, true) : "Inte körd"}</div></div>
        </section>

        <section className="panel record-panel">
          <div className="panel-heading"><div><h2>Aktuella diarieträffar</h2><p className="panel-note">Poster ligger kvar för spårbarhet även om kommunen senare avslutar ärendet.</p></div></div>
          {recordRows.length === 0 ? (
            <div className="empty record-empty"><strong>Inga poster har hittats ännu.</strong><span>{automated && source?.source.enabled ? "Kör bevakningen från kontrollpanelen för att hämta den första baslinjen." : "Kommunen saknar ännu en verifierad automatisk källa."}</span></div>
          ) : (
            <div className="record-list">
              {recordRows.map((record) => (
                <Link className="record-card" href={`/records/${record.id}`} key={record.id}>
                  <div className="record-card-main">
                    <div className="record-card-kicker"><span>{record.diaryNumber ?? "Diarienummer saknas"}</span><span>·</span><span>{formatDate(record.registeredDate)}</span></div>
                    <h3>{record.title}</h3>
                    <div className="record-card-meta"><span>{record.status ?? "Status saknas"}</span>{record.classificationCode && <span>Kod {record.classificationCode}</span>}</div>
                  </div>
                  <div className="record-card-side"><span className={`confidence confidence-${record.confidence}`}>{confidenceLabel(record.confidence)}</span><span className="record-arrow" aria-hidden="true">→</span></div>
                </Link>
              ))}
            </div>
          )}
        </section>
    </AdminShell>
  );
}
