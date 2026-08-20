"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { CategoryItem, KeywordItem, RecordListItem, ResultColumnKey, ResultPreferences } from "../lib/record-data";
import { DEFAULT_RESULT_PREFERENCES } from "../lib/record-data";
import { caseStatusKind, caseStatusLabel, caseStatusRank, confidenceLabel, formatDate } from "../lib/display";
import { KeywordEditor } from "./keyword-editor";
import { LoadingSpinner } from "./loading-spinner";

type RecordSortKey = Exclude<ResultColumnKey, "actions">;
const sortableHeaderStyle = { display: "inline-flex", alignItems: "center", gap: ".35rem", padding: 0, border: 0, color: "inherit", background: "transparent", font: "inherit", fontWeight: 800, letterSpacing: "inherit", textTransform: "inherit" } as const;
const columnFilterStyle = { width: "100%", minWidth: "6.5rem", marginTop: ".55rem", padding: ".38rem .45rem", border: "1px solid var(--line)", borderRadius: ".5rem", color: "var(--ink)", background: "white", fontSize: ".72rem", fontWeight: 500, letterSpacing: "normal", textTransform: "none" } as const;
const COLUMN_OPTIONS: Array<{ key: ResultColumnKey; label: string; mandatory?: boolean }> = [
  { key: "municipality", label: "Kommun" }, { key: "status", label: "Status" }, { key: "record", label: "Ärende", mandatory: true }, { key: "date", label: "Datum" }, { key: "documents", label: "Handlingar" }, { key: "keywords", label: "Sökord" }, { key: "categories", label: "Kategorier" }, { key: "actions", label: "Åtgärder" }
];

function normalizePreferences(value: unknown): ResultPreferences {
  if (!value || typeof value !== "object" || Array.isArray(value)) return DEFAULT_RESULT_PREFERENCES;
  const candidate = value as { visibleColumns?: unknown };
  const visibleColumns = Array.isArray(candidate.visibleColumns) ? candidate.visibleColumns.filter((key): key is ResultColumnKey => COLUMN_OPTIONS.some((option) => option.key === key)) : DEFAULT_RESULT_PREFERENCES.visibleColumns;
  return { visibleColumns: [...new Set([...visibleColumns, "record"])] as ResultColumnKey[] };
}

function parseKeywordRows(value: unknown): KeywordItem[] | null {
  const rows = Array.isArray(value) ? value : (value && typeof value === "object" && Array.isArray((value as { keywords?: unknown }).keywords) ? (value as { keywords: unknown[] }).keywords : null);
  if (!rows) return null;
  const parsed = rows.flatMap((item) => {
    if (typeof item === "string") return [{ id: item, keyword: item, enabled: true }];
    if (!item || typeof item !== "object") return [];
    const row = item as { id?: unknown; keyword?: unknown; enabled?: unknown };
    return typeof row.id === "string" && typeof row.keyword === "string" ? [{ id: row.id, keyword: row.keyword, enabled: row.enabled !== false }] : [];
  });
  return parsed;
}

export function RecordResultsClient({ initialRows, initialCategories, initialKeywords, initialPreferences, archivedView = false, showMunicipality = true, allowKeywordEditing = false }: {
  initialRows: RecordListItem[];
  initialCategories: CategoryItem[];
  initialKeywords: KeywordItem[];
  initialPreferences?: ResultPreferences;
  archivedView?: boolean;
  showMunicipality?: boolean;
  allowKeywordEditing?: boolean;
}) {
  const [rows, setRows] = useState(initialRows);
  const [categories, setCategories] = useState(initialCategories);
  const [keywords, setKeywords] = useState(initialKeywords);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [category, setCategory] = useState("all");
  const [keyword, setKeyword] = useState("all");
  const [municipality, setMunicipality] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [documentFilter, setDocumentFilter] = useState("all");
  const [sortKey, setSortKey] = useState<RecordSortKey | null>(null);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [newCategory, setNewCategory] = useState("");
  const [message, setMessage] = useState("");
  const [preferences, setPreferences] = useState<ResultPreferences>(() => normalizePreferences(initialPreferences));
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [preferencesSaving, setPreferencesSaving] = useState(false);
  const [keywordsSaving, setKeywordsSaving] = useState(false);

  const municipalities = useMemo(() => [...new Map(rows.map((row) => [row.municipalityId, row.municipalityName])).entries()].sort((a, b) => a[1].localeCompare(b[1], "sv")), [rows]);
  const visibleColumns = useMemo(() => new Set(preferences.visibleColumns), [preferences.visibleColumns]);
  const activeKeywordValues = useMemo(() => keywords.filter((item) => item.enabled).map((item) => item.keyword), [keywords]);
  const filtered = useMemo(() => {
    const matching = rows.filter((row) => {
      const haystack = `${row.title} ${row.diaryNumber ?? ""} ${row.municipalityName}`.toLocaleLowerCase("sv-SE");
      return (!query || haystack.includes(query.toLocaleLowerCase("sv-SE"))) && (status === "all" || caseStatusKind(row.status) === status) && (category === "all" || row.categoryIds.includes(category)) && (keyword === "all" || row.keywordIds.includes(keyword)) && (municipality === "all" || row.municipalityId === municipality) && (!fromDate || (row.registeredDate ?? "") >= fromDate) && (!toDate || (row.registeredDate ?? "") <= toDate) && (documentFilter === "all" || (documentFilter === "with" ? row.documentCount > 0 : row.documentCount === 0));
    });
    if (!sortKey) return matching;
    const categoryNames = new Map(categories.map((item) => [item.id, item.name]));
    const keywordNames = new Map(keywords.map((item) => [item.id, item.keyword]));
    const factor = sortDirection === "asc" ? 1 : -1;
    return [...matching].sort((left, right) => {
      const comparison = sortKey === "municipality" ? left.municipalityName.localeCompare(right.municipalityName, "sv") : sortKey === "status" ? caseStatusRank(left.status) - caseStatusRank(right.status) || caseStatusLabel(left.status).localeCompare(caseStatusLabel(right.status), "sv") : sortKey === "record" ? `${left.diaryNumber ?? ""} ${left.title}`.localeCompare(`${right.diaryNumber ?? ""} ${right.title}`, "sv") : sortKey === "date" ? (left.registeredDate ?? "").localeCompare(right.registeredDate ?? "") : sortKey === "documents" ? left.documentCount - right.documentCount : sortKey === "keywords" ? left.keywordIds.map((id) => keywordNames.get(id) ?? "").sort().join(", ").localeCompare(right.keywordIds.map((id) => keywordNames.get(id) ?? "").sort().join(", "), "sv") : left.categoryIds.map((id) => categoryNames.get(id) ?? "").sort().join(", ").localeCompare(right.categoryIds.map((id) => categoryNames.get(id) ?? "").sort().join(", "), "sv");
      return comparison * factor || left.title.localeCompare(right.title, "sv");
    });
  }, [rows, categories, keywords, query, status, category, keyword, municipality, fromDate, toDate, documentFilter, sortKey, sortDirection]);

  function sortRecords(key: RecordSortKey) {
    if (sortKey === key) setSortDirection((current) => current === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDirection(key === "date" || key === "documents" ? "desc" : "asc"); }
  }
  function sortIndicator(key: RecordSortKey) { return sortKey === key ? (sortDirection === "asc" ? "↑" : "↓") : "↕"; }

  async function updatePreferences(next: ResultPreferences) {
    const previous = preferences;
    const normalized = normalizePreferences(next);
    setPreferences(normalized); setPreferencesSaving(true); setMessage("Sparar kolumner…");
    try {
      const response = await fetch("/api/result-preferences", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(normalized) });
      const payload = await response.json() as { preferences?: unknown; resultPreferences?: unknown; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Kunde inte spara kolumnerna");
      setPreferences(normalizePreferences(payload.preferences ?? payload.resultPreferences ?? normalized)); setMessage("Kolumner sparade");
    } catch (error) { setPreferences(previous); setMessage(error instanceof Error ? error.message : "Kunde inte spara kolumnerna"); }
    finally { setPreferencesSaving(false); }
  }

  async function updateKeywords(nextValues: string[]) {
    setKeywordsSaving(true); setMessage("Sparar sökord…");
    try {
      const response = await fetch("/api/keywords", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ keywords: nextValues }) });
      const payload = await response.json() as { keywords?: unknown; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Kunde inte spara sökorden");
      const parsed = parseKeywordRows(payload.keywords ?? payload); if (parsed) setKeywords(parsed); setMessage("Sökord sparade"); return true;
    } catch (error) { setMessage(error instanceof Error ? error.message : "Kunde inte spara sökorden"); return false; }
    finally { setKeywordsSaving(false); }
  }

  async function updateRecord(recordId: string, change: { archived?: boolean; categoryIds?: string[]; operationalStatus?: "active" | null }) {
    setMessage("Sparar…");
    const response = await fetch(`/api/records/${recordId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(change) });
    const payload = await response.json() as { error?: string };
    if (!response.ok) return setMessage(payload.error ?? "Kunde inte spara");
    if (typeof change.archived === "boolean") setRows((items) => items.filter((item) => item.id !== recordId));
    else setRows((items) => items.map((item) => item.id === recordId ? { ...item, ...(change.categoryIds ? { categoryIds: change.categoryIds } : {}), ...(Object.hasOwn(change, "operationalStatus") ? { operationalStatus: change.operationalStatus ?? null } : {}) } : item));
    setMessage("Sparat");
  }

  async function createCategory() {
    const name = newCategory.trim(); if (!name) return;
    const response = await fetch("/api/categories", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
    const payload = await response.json() as { error?: string; category?: CategoryItem };
    if (response.ok && payload.category) { setCategories((items) => [...items, payload.category!].sort((a, b) => a.name.localeCompare(b.name, "sv"))); setNewCategory(""); setMessage("Kategorin skapades"); }
    else setMessage(payload.error ?? "Kategorin kunde inte skapas");
  }

  const columnCount = COLUMN_OPTIONS.filter((column) => column.key !== "municipality" || showMunicipality).filter((column) => visibleColumns.has(column.key)).length;
  return <>
    {allowKeywordEditing && <section className="panel result-keyword-panel"><div className="panel-heading"><div><h2>Sökord för bevakning</h2><p className="panel-note">Varje sökord söks separat i de aktiverade källorna och visas på de ärenden som gav utslag.</p></div><span className="status" role="status" aria-live="polite">{keywordsSaving && <LoadingSpinner />} {keywordsSaving ? "Sparar…" : ""}</span></div><KeywordEditor keywords={activeKeywordValues} onChange={updateKeywords} disabled={keywordsSaving} /></section>}
    <section className="panel filters-panel"><div className="panel-heading"><div><h2>Filter</h2><p className="panel-note">{filtered.length} av {rows.length} ärenden visas.</p></div><span className="status" role="status">{message}</span></div><div className="filter-grid">
      <label className="field"><span>Fritext</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Diarienummer, adress eller rubrik" /></label>
      {showMunicipality && <label className="field"><span>Kommun</span><select className="select select-wide" value={municipality} onChange={(event) => setMunicipality(event.target.value)}><option value="all">Alla kommuner</option>{municipalities.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>}
      <label className="field"><span>Status</span><select className="select select-wide" value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">Alla statusar</option><option value="ongoing">Pågående</option><option value="closed">Avslutade</option><option value="unknown">Okända</option></select></label>
      <label className="field"><span>Sökord</span><select className="select select-wide" value={keyword} onChange={(event) => setKeyword(event.target.value)}><option value="all">Alla sökord</option>{keywords.map((item) => <option key={item.id} value={item.id}>{item.keyword}{item.enabled ? "" : " (inaktivt)"}</option>)}</select></label>
      <label className="field"><span>Kategori</span><select className="select select-wide" value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">Alla kategorier</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="field"><span>Från datum</span><input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></label><label className="field"><span>Till datum</span><input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></label>
    </div><div className="category-create"><input value={newCategory} maxLength={40} onChange={(event) => setNewCategory(event.target.value)} placeholder="Ny egen kategori" /><button className="button button-secondary button-small" type="button" onClick={createCategory}>Skapa kategori</button></div></section>
    <section className="panel results-panel"><div className="panel-heading results-heading"><div><h2>{archivedView ? "Arkiverade ärenden" : "Diarieträffar"}</h2><p className="panel-note">Pågående ärenden visas först tills du väljer en annan sortering. Klicka på en rubrik för att byta riktning.</p></div><div className="column-preferences"><button className="column-preferences-button" type="button" aria-label="Visa eller dölj kolumner" aria-expanded={preferencesOpen} onClick={() => setPreferencesOpen((current) => !current)}>⚙<span className="sr-only"> Kolumner</span></button>{preferencesOpen && <div className="column-preferences-popover" role="dialog" aria-label="Kolumninställningar"><strong>Visa kolumner</strong>{COLUMN_OPTIONS.map((column) => { const available = column.key !== "municipality" || showMunicipality; const checked = visibleColumns.has(column.key); return <label key={column.key} className={!available ? "column-preference-disabled" : ""}><input type="checkbox" checked={checked && available} disabled={!available || column.mandatory || preferencesSaving} onChange={(event) => { const next = event.target.checked ? [...preferences.visibleColumns, column.key] : preferences.visibleColumns.filter((key) => key !== column.key); void updatePreferences({ visibleColumns: next }); }} />{column.label}{column.mandatory ? " (alltid)" : ""}</label>; })}{preferencesSaving && <span className="panel-note"><LoadingSpinner /> Sparar…</span>}</div>}</div></div>
      <div className="table-wrap"><table className="results-table"><thead><tr>
        {showMunicipality && visibleColumns.has("municipality") && <th aria-sort={sortKey === "municipality" ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}><button type="button" style={sortableHeaderStyle} onClick={() => sortRecords("municipality")}>Kommun <span aria-hidden="true">{sortIndicator("municipality")}</span></button><select aria-label="Filtrera resultat på kommun" style={columnFilterStyle} value={municipality} onChange={(event) => setMunicipality(event.target.value)}><option value="all">Alla kommuner</option>{municipalities.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></th>}
        {visibleColumns.has("status") && <th aria-sort={sortKey === "status" ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}><button type="button" style={sortableHeaderStyle} onClick={() => sortRecords("status")}>Status <span aria-hidden="true">{sortIndicator("status")}</span></button><select aria-label="Filtrera resultat på status" style={columnFilterStyle} value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">Alla statusar</option><option value="ongoing">Pågående</option><option value="closed">Avslutade</option><option value="unknown">Okända</option></select></th>}
        <th aria-sort={sortKey === "record" ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}><button type="button" style={sortableHeaderStyle} onClick={() => sortRecords("record")}>Ärende <span aria-hidden="true">{sortIndicator("record")}</span></button><input aria-label="Filtrera på diarienummer, adress eller rubrik" style={{ ...columnFilterStyle, minWidth: "12rem" }} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Sök ärende…" /></th>
        {visibleColumns.has("date") && <th aria-sort={sortKey === "date" ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}><button type="button" style={sortableHeaderStyle} onClick={() => sortRecords("date")}>Datum <span aria-hidden="true">{sortIndicator("date")}</span></button><div style={{ display: "grid", gap: ".3rem" }}><input aria-label="Filtrera från datum" title="Från datum" type="date" style={{ ...columnFilterStyle, minWidth: "7.6rem" }} value={fromDate} onChange={(event) => setFromDate(event.target.value)} /><input aria-label="Filtrera till datum" title="Till datum" type="date" style={{ ...columnFilterStyle, minWidth: "7.6rem", marginTop: 0 }} value={toDate} onChange={(event) => setToDate(event.target.value)} /></div></th>}
        {visibleColumns.has("documents") && <th aria-sort={sortKey === "documents" ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}><button type="button" style={sortableHeaderStyle} onClick={() => sortRecords("documents")}>Handlingar <span aria-hidden="true">{sortIndicator("documents")}</span></button><select aria-label="Filtrera på förekomst av handlingar" style={columnFilterStyle} value={documentFilter} onChange={(event) => setDocumentFilter(event.target.value)}><option value="all">Alla</option><option value="with">Med handlingar</option><option value="without">Utan handlingar</option></select></th>}
        {visibleColumns.has("keywords") && <th aria-sort={sortKey === "keywords" ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}><button type="button" style={sortableHeaderStyle} onClick={() => sortRecords("keywords")}>Sökord <span aria-hidden="true">{sortIndicator("keywords")}</span></button><select aria-label="Filtrera resultat på sökord" style={columnFilterStyle} value={keyword} onChange={(event) => setKeyword(event.target.value)}><option value="all">Alla sökord</option>{keywords.map((item) => <option key={item.id} value={item.id}>{item.keyword}{item.enabled ? "" : " (inaktivt)"}</option>)}</select></th>}
        {visibleColumns.has("categories") && <th aria-sort={sortKey === "categories" ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}><button type="button" style={sortableHeaderStyle} onClick={() => sortRecords("categories")}>Kategorier <span aria-hidden="true">{sortIndicator("categories")}</span></button><select aria-label="Filtrera resultat på kategori" style={columnFilterStyle} value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">Alla kategorier</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></th>}
        {visibleColumns.has("actions") && <th><span className="sr-only">Åtgärder</span></th>}
      </tr></thead><tbody>{filtered.length === 0 ? <tr><td colSpan={Math.max(1, columnCount)}><div className="empty">Inga ärenden matchar filtren.</div></td></tr> : filtered.map((row) => { const kind = caseStatusKind(row.status); return <tr key={row.id}>
        {showMunicipality && visibleColumns.has("municipality") && <td><Link className="municipality-link" href={`/municipalities/${row.municipalityId}`}>{row.municipalityName}</Link></td>}
        {visibleColumns.has("status") && <td><span className={`case-status case-status-${kind}`}>{caseStatusLabel(row.status)}</span></td>}
        <td className="result-title"><Link href={`/records/${row.id}`}>{row.diaryNumber ?? "Dnr saknas"}</Link><strong>{row.title}</strong><span>{confidenceLabel(row.confidence)}</span></td>
        {visibleColumns.has("date") && <td>{formatDate(row.registeredDate)}</td>}{visibleColumns.has("documents") && <td>{row.documentCount}</td>}
        {visibleColumns.has("keywords") && <td><div className="category-chips">{row.keywordIds.map((id) => { const item = keywords.find((candidate) => candidate.id === id); return item ? <span className="category-chip" key={id}>{item.keyword}{item.enabled ? "" : " (inaktivt)"}</span> : null; })}</div></td>}
        {visibleColumns.has("categories") && <td><div className="category-chips">{row.categoryIds.map((id) => { const item = categories.find((candidate) => candidate.id === id); return item ? <span className="category-chip" key={id}>{item.name}</span> : null; })}</div></td>}
        {visibleColumns.has("actions") && <td className="result-actions"><details className="tag-picker"><summary>Hantera</summary><div className="tag-picker-menu"><strong>Kategorier</strong>{categories.map((item) => { const selected = row.categoryIds.includes(item.id); return <button type="button" className={`category-option ${selected ? "selected" : ""}`} key={item.id} onClick={() => updateRecord(row.id, { categoryIds: selected ? row.categoryIds.filter((id) => id !== item.id) : [...row.categoryIds, item.id] })}>{selected ? "✓" : "+"} {item.name}</button>; })}<label className="active-tower-toggle"><input type="checkbox" checked={row.operationalStatus === "active"} onChange={(event) => updateRecord(row.id, { operationalStatus: event.target.checked ? "active" : null })} /> Aktivt kyltorn på kartan</label><button className="archive-action" type="button" onClick={() => updateRecord(row.id, { archived: !archivedView })}>{archivedView ? "Återställ" : "Arkivera"}</button></div></details></td>}
      </tr>; })}</tbody></table></div>
    </section>
  </>;
}
