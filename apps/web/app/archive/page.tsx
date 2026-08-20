import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AdminShell, DatabaseNotice } from "../../components/admin-shell";
import { RecordResultsClient } from "../../components/record-results-client";
import { hasSession } from "../../lib/auth";
import { loadRecordList } from "../../lib/record-data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Arkiv | Kyltornet", robots: { index: false, follow: false } };

export default async function ArchivePage() {
  if (!(await hasSession(await cookies()))) redirect("/login");
  let data: Awaited<ReturnType<typeof loadRecordList>> | null = null;
  let loadError: unknown;
  try {
    data = await loadRecordList({ archived: true });
  } catch (error) {
    loadError = error;
  }
  if (!data) return <AdminShell activeTab="archive"><DatabaseNotice configured={Boolean(process.env.DATABASE_URL)} message={loadError instanceof Error ? loadError.message : undefined} /></AdminShell>;
  return <AdminShell activeTab="archive"><div className="section-heading"><p className="eyebrow">Sparat för senare</p><h1>Arkiv</h1><p className="lede">Arkiverade ärenden och deras handlingar. Du kan återställa dem när som helst.</p></div><RecordResultsClient archivedView initialRows={data.rows} initialCategories={data.categories} initialKeywords={data.keywords} initialPreferences={data.resultPreferences} /></AdminShell>;
}
