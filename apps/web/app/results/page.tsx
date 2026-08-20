import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AdminShell, DatabaseNotice } from "../../components/admin-shell";
import { RecordResultsClient } from "../../components/record-results-client";
import { hasSession } from "../../lib/auth";
import { loadRecordList } from "../../lib/record-data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Resultat | Kyltornet", robots: { index: false, follow: false } };

export default async function ResultsPage() {
  if (!(await hasSession(await cookies()))) redirect("/login");
  let data: Awaited<ReturnType<typeof loadRecordList>> | null = null;
  let loadError: unknown;
  try {
    data = await loadRecordList();
  } catch (error) {
    loadError = error;
  }
  if (!data) return <AdminShell activeTab="results"><DatabaseNotice configured={Boolean(process.env.DATABASE_URL)} message={loadError instanceof Error ? loadError.message : undefined} /></AdminShell>;
  return <AdminShell activeTab="results"><div className="section-heading"><p className="eyebrow">Samlad bevakning</p><h1>Resultat</h1><p className="lede">Alla aktuella diarieträffar från de valda kommunerna, samlade på ett ställe.</p></div><RecordResultsClient initialRows={data.rows} initialCategories={data.categories} initialKeywords={data.keywords} initialPreferences={data.resultPreferences} allowKeywordEditing /></AdminShell>;
}
