import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { categories, ensureDatabaseReady, municipalities, recordCategories, recordDocuments, recordKeywords, recordLocations, records, recordVersions, searchKeywords, sources } from "@kyltornet/db";
import { AdminShell, DatabaseNotice } from "../../../components/admin-shell";
import { buildRequestEmail, caseStatusKind, caseStatusLabel, collectExternalLinks, confidenceLabel, displayMetadata, formatDate, safeExternalUrl } from "../../../lib/display";
import { hasSession } from "../../../lib/auth";
import { RecordManager } from "../../../components/record-manager";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Diarieärende | Kyltornet",
  description: "Metadata och originalkällor för ett hittat kyltornsärende.",
  robots: { index: false, follow: false }
};

type PageProps = { params: Promise<{ recordId: string }> };

async function loadRecord(recordId: string) {
  try {
    const db = await ensureDatabaseReady();
    const [rows, versions, documents, categoryRows, assignments, keywordRows, location] = await Promise.all([
      db.select({ record: records, municipality: municipalities, source: sources }).from(records).innerJoin(municipalities, eq(records.municipalityId, municipalities.id)).innerJoin(sources, eq(records.sourceId, sources.id)).where(eq(records.id, recordId)).limit(1),
      db.select().from(recordVersions).where(eq(recordVersions.recordId, recordId)).orderBy(desc(recordVersions.createdAt)),
      db.select().from(recordDocuments).where(eq(recordDocuments.recordId, recordId)).orderBy(desc(recordDocuments.statusDate), desc(recordDocuments.lastSeenAt)),
      db.select().from(categories).orderBy(asc(categories.name)),
      db.select().from(recordCategories).where(eq(recordCategories.recordId, recordId)),
      db.select({ id: searchKeywords.id, keyword: searchKeywords.keyword, enabled: searchKeywords.enabled }).from(recordKeywords).innerJoin(searchKeywords, eq(recordKeywords.keywordId, searchKeywords.id)).where(eq(recordKeywords.recordId, recordId)).orderBy(asc(searchKeywords.keyword)),
      db.select().from(recordLocations).where(eq(recordLocations.recordId, recordId)).limit(1)
    ]);
    return { ok: true as const, row: rows[0] ?? null, versions, documents, categoryRows, assignments, keywordRows, location: location[0] ?? null };
  } catch (error) {
    return { ok: false as const, error };
  }
}

export default async function RecordPage({ params }: PageProps) {
  if (!(await hasSession(await cookies()))) redirect("/login");
  const { recordId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(recordId)) notFound();
  const databaseConfigured = Boolean(process.env.DATABASE_URL);
  const result = await loadRecord(recordId);
  if (!result.ok) {
    return <AdminShell backHref="/" backLabel="Alla kommuner"><DatabaseNotice configured={databaseConfigured} message={databaseConfigured && result.error instanceof Error ? result.error.message : undefined} /></AdminShell>;
  }
  if (!result.row) notFound();

  const { row, versions, documents, categoryRows, assignments, keywordRows, location } = result;
  const metadata = row.record.rawMetadata ?? {};
  const links = collectExternalLinks(metadata, row.record.sourceUrl);
  const metadataRows = displayMetadata(metadata);
  const documentLinks = documents.map((document) => ({ document, requestUrl: safeExternalUrl(document.requestUrl) })).filter((item): item is { document: (typeof documents)[number]; requestUrl: string } => Boolean(item.requestUrl));
  const sourceHost = safeExternalUrl(row.record.sourceUrl) ? new URL(row.record.sourceUrl).hostname.replace(/^www\./, "") : "kommunens diarium";
  const caseRequestEmail = buildRequestEmail({ municipalityId: row.municipality.id, diaryNumber: row.record.diaryNumber, title: row.record.title });

  return (
    <AdminShell activeTab={row.record.archivedAt ? "archive" : "results"} backHref={`/municipalities/${row.municipality.id}`} backLabel={row.municipality.name}>
        <article>
          <div className="record-detail-heading">
            <div>
              <p className="eyebrow">{row.municipality.name} · {row.record.diaryNumber ?? "diarienummer saknas"}</p>
              <h1>{row.record.title}</h1>
            </div>
            <span className={`confidence confidence-${row.record.confidence}`}>{confidenceLabel(row.record.confidence)}</span>
          </div>

          <section className="detail-grid">
            <div className="panel detail-main-panel">
              <div className="panel-heading"><div><h2>Ärendeuppgifter</h2><p className="panel-note">Metadata som publicerats i kommunens källa.</p></div></div>
              <dl className="metadata-list">
                <div><dt>Kommun</dt><dd><Link href={`/municipalities/${row.municipality.id}`}>{row.municipality.name}</Link></dd></div>
                <div><dt>Diarienummer</dt><dd>{row.record.diaryNumber ?? "Saknas"}</dd></div>
                <div><dt>Registrerat</dt><dd>{formatDate(row.record.registeredDate)}</dd></div>
                <div><dt>Status</dt><dd><span className={`case-status case-status-${caseStatusKind(row.record.status)}`}>{caseStatusLabel(row.record.status)}</span></dd></div>
                <div><dt>Matchande sökord</dt><dd>{keywordRows.length ? <div className="category-chips">{keywordRows.map((item) => <span className="category-chip" key={item.id}>{item.keyword}{item.enabled ? "" : " (inaktivt)"}</span>)}</div> : "Äldre träff utan sparat sökord"}</dd></div>
                <div><dt>Klassificeringskod</dt><dd>{row.record.classificationCode ?? "Saknas"}</dd></div>
                {location?.address && <div><dt>Adress/plats</dt><dd>{location.address}{location.latitude && location.longitude ? " (geokodad, ungefärlig position)" : ""}</dd></div>}
                <div><dt>Först upptäckt</dt><dd>{formatDate(row.record.firstSeenAt, true)}</dd></div>
                <div><dt>Senast sedd</dt><dd>{formatDate(row.record.lastSeenAt, true)}</dd></div>
                {metadataRows.map((item) => <div key={item.key}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}
              </dl>
            </div>

            <aside className="detail-sidebar">
              <section className="panel source-panel">
                <div className="panel-heading"><div><h2>Original och handlingar</h2><p className="panel-note">Länkar öppnas hos kommunen i en ny flik.</p></div></div>
                {links.length ? <div className="external-links">{links.map((link) => <a className="external-link" href={link.href} target="_blank" rel="noreferrer noopener" key={link.href}><span>{link.label}</span><small>{new URL(link.href).hostname.replace(/^www\./, "")}</small><b aria-hidden="true">↗</b></a>)}</div> : <div className="empty">Källan innehöll ingen separat publik ärendelänk.</div>}
                {caseRequestEmail && <a className="prefilled-request case-request" href={caseRequestEmail}>Begär ut ärendet med diarienummer och rubrik ifyllda</a>}
                <p className="source-caption">Källa: {sourceHost}. Kyltornet sparar endast offentlig diarimetadata, inte dokumentfiler.</p>
              </section>

              <section className="panel source-panel">
                <div className="panel-heading"><div><h2>Handlingar och beslut</h2><p className="panel-note">Kommunen visar metadata här. Begär själva handlingen från registratorn.</p></div></div>
                {documentLinks.length ? <div className="external-links">{documentLinks.map(({ document, requestUrl }) => {
                  const label = document.type || document.subtitle || "Diariehandling";
                  const detail = [document.subtitle, document.status, document.statusDate ? formatDate(document.statusDate) : null].filter(Boolean).join(" · ");
                  const requestEmail = buildRequestEmail({ municipalityId: row.municipality.id, diaryNumber: row.record.diaryNumber, title: row.record.title, documentLabel: detail || label });
                  const actionLabel = /\/download\//i.test(requestUrl) ? "Öppna publicerad handling" : /kontakta-oss/i.test(requestUrl) ? "Öppna kommunens kontaktformulär" : "Visa handlingens metadata";
                  return <div className="document-request" key={document.id}><a className="external-link" href={requestUrl} target="_blank" rel="noreferrer noopener"><span>{actionLabel} · {label}</span><small>{detail || "Metadata registrerad"}</small><b aria-hidden="true">↗</b></a>{requestEmail && <a className="prefilled-request" href={requestEmail}>Begär ut med ärendeuppgifter ifyllda</a>}</div>;
                })}</div> : <div className="empty">Inga handlingar har publicerats i källans metadata ännu.</div>}
                <p className="source-caption">Dokumentfiler laddas inte ner eller lagras av Kyltornet. Länken öppnar kommunens officiella väg för att begära ut handlingen.</p>
              </section>

              <RecordManager recordId={row.record.id} initialCategories={categoryRows.map(({ id, name, isSystem }) => ({ id, name, isSystem }))} initialSelected={assignments.map(({ categoryId }) => categoryId)} initialArchived={Boolean(row.record.archivedAt)} initialOperationalStatus={location?.operationalStatus ?? null} />

              <section className="panel source-panel">
                <div className="panel-heading"><div><h2>Versionshistorik</h2><p className="panel-note">Innehållsändringar som bevakningen har upptäckt.</p></div></div>
                <ol className="version-list">
                  <li><span>Nuvarande version</span><time>{formatDate(row.record.updatedAt, true)}</time></li>
                  {versions.map((version) => <li key={version.id}><span>Tidigare version</span><time>{formatDate(version.createdAt, true)}</time></li>)}
                </ol>
              </section>
            </aside>
          </section>
        </article>
    </AdminShell>
  );
}
