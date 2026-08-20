import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { appSettings, categories, DEFAULT_RESULT_PREFERENCES, ensureDatabaseReady, municipalities, recordCategories, recordDocuments, recordKeywords, recordLocations, records, searchKeywords, type ResultPreferences } from "@kyltornet/db";
import { caseStatusRank } from "./display";

export type { ResultColumnKey, ResultPreferences } from "@kyltornet/db";
export { DEFAULT_RESULT_PREFERENCES } from "@kyltornet/db";

export type RecordListItem = {
  id: string;
  municipalityId: string;
  municipalityName: string;
  diaryNumber: string | null;
  title: string;
  status: string | null;
  registeredDate: string | null;
  classificationCode: string | null;
  confidence: string;
  documentCount: number;
  categoryIds: string[];
  keywordIds: string[];
  operationalStatus: string | null;
};

export type CategoryItem = { id: string; name: string; isSystem: boolean };
export type KeywordItem = { id: string; keyword: string; enabled: boolean };

export async function loadRecordList(options: { municipalityId?: string; archived?: boolean } = {}) {
  const db = await ensureDatabaseReady();
  const archiveCondition = options.archived ? isNotNull(records.archivedAt) : isNull(records.archivedAt);
  const where = options.municipalityId ? and(archiveCondition, eq(records.municipalityId, options.municipalityId)) : archiveCondition;
  const rows = await db.select({ record: records, municipality: municipalities, location: recordLocations })
    .from(records)
    .innerJoin(municipalities, eq(records.municipalityId, municipalities.id))
    .leftJoin(recordLocations, eq(recordLocations.recordId, records.id))
    .where(where);
  const ids = rows.map(({ record }) => record.id);
  const [categoryRows, categoryAssignments, keywordRows, keywordAssignments, documents, preferenceRows] = await Promise.all([
    db.select().from(categories).orderBy(asc(categories.name)),
    ids.length ? db.select().from(recordCategories).where(inArray(recordCategories.recordId, ids)) : [],
    db.select().from(searchKeywords).orderBy(asc(searchKeywords.keyword)),
    ids.length ? db.select().from(recordKeywords).where(inArray(recordKeywords.recordId, ids)) : [],
    ids.length ? db.select({ recordId: recordDocuments.recordId }).from(recordDocuments).where(inArray(recordDocuments.recordId, ids)) : [],
    db.select({ resultPreferences: appSettings.resultPreferences }).from(appSettings).where(eq(appSettings.id, 1)).limit(1)
  ]);
  const categoryMap = new Map<string, string[]>();
  for (const assignment of categoryAssignments) categoryMap.set(assignment.recordId, [...(categoryMap.get(assignment.recordId) ?? []), assignment.categoryId]);
  const keywordMap = new Map<string, string[]>();
  for (const assignment of keywordAssignments) keywordMap.set(assignment.recordId, [...(keywordMap.get(assignment.recordId) ?? []), assignment.keywordId]);
  const documentMap = new Map<string, number>();
  for (const document of documents) documentMap.set(document.recordId, (documentMap.get(document.recordId) ?? 0) + 1);
  const result: RecordListItem[] = rows.map(({ record, municipality, location }) => ({
    id: record.id,
    municipalityId: record.municipalityId,
    municipalityName: municipality.name,
    diaryNumber: record.diaryNumber,
    title: record.title,
    status: record.status,
    registeredDate: record.registeredDate,
    classificationCode: record.classificationCode,
    confidence: record.confidence,
    documentCount: documentMap.get(record.id) ?? 0,
    categoryIds: categoryMap.get(record.id) ?? [],
    keywordIds: keywordMap.get(record.id) ?? [],
    operationalStatus: location?.operationalStatus ?? null
  }));
  result.sort((left, right) => caseStatusRank(left.status) - caseStatusRank(right.status) || (right.registeredDate ?? "").localeCompare(left.registeredDate ?? ""));
  return {
    rows: result,
    categories: categoryRows.map(({ id, name, isSystem }) => ({ id, name, isSystem })),
    keywords: keywordRows.map(({ id, keyword, enabled }) => ({ id, keyword, enabled })),
    resultPreferences: preferenceRows[0]?.resultPreferences ?? { visibleColumns: [...DEFAULT_RESULT_PREFERENCES.visibleColumns] } satisfies ResultPreferences
  };
}
