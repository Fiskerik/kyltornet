"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { CategoryItem, RecordListItem } from "../lib/record-data";
import { caseStatusKind, caseStatusLabel, confidenceLabel, formatDate } from "../lib/display";

export function RecordResultsClient({ initialRows, initialCategories, archivedView = false, showMunicipality = true }: { initialRows: RecordListItem[]; initialCategories: CategoryItem[]; archivedView?: boolean; showMunicipality?: boolean }) {
  const [rows, setRows] = useState(initialRows);
  const [categories, setCategories] = useState(initialCategories);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [category, setCategory] = useState("all");
  const [municipality, setMunicipality] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [message, setMessage] = useState("");
  const municipalities = useMemo(() => [...new Map(rows.map((row) => [row.municipalityId, row.municipalityName])).entries()].sort((a, b) => a[1].localeCompare(b[1], "sv")), [rows]);
  const filtered = useMemo(() => rows.filter((row) => {
    const haystack = `${row.title} ${row.diaryNumber ?? ""} ${row.municipalityName}`.toLocaleLowerCase("sv-SE");
    return (!query || haystack.includes(query.toLocaleLowerCase("sv-SE")))
      && (status === "all" || caseStatusKind(row.status) === status)
      && (category === "all" || row.categoryIds.includes(category))
      && (municipality === "all" || row.municipalityId === municipality)
      && (!fromDate || (row.registeredDate ?? "") >= fromDate)
      && (!toDate || (row.registeredDate ?? "") <= toDate);
  }), [rows, query, status, category, municipality, fromDate, toDate]);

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
    const name = newCategory.trim();
    if (!name) return;
    const response = await fetch("/api/categories", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
    const payload = await response.json() as { error?: string; category?: CategoryItem };
    if (response.ok && payload.category) {
      setCategories((items) => [...items, payload.category!].sort((a, b) => a.name.localeCompare(b.name, "sv")));
      setNewCategory("");
      setMessage("Kategorin skapades");
    } else setMessage(payload.error ?? "Kategorin kunde inte skapas");
  }

  return <>
    <section className="panel filters-panel">
      <div className="panel-heading"><div><h2>Filter</h2><p className="panel-note">{filtered.length} av {rows.length} ärenden visas.</p></div><span className="status" role="status">{message}</span></div>
      <div className="filter-grid">
        <label className="field"><span>Fritext</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Diarienummer, adress eller rubrik" /></label>
        {showMunicipality && <label className="field"><span>Kommun</span><select className="select select-wide" value={municipality} onChange={(event) => setMunicipality(event.target.value)}><option value="all">Alla kommuner</option>{municipalities.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>}
        <label className="field"><span>Status</span><select className="select select-wide" value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">Alla statusar</option><option value="ongoing">Pågående</option><option value="closed">Avslutade</option><option value="unknown">Okända</option></select></label>
        <label className="field"><span>Kategori</span><select className="select select-wide" value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">Alla kategorier</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="field"><span>Från datum</span><input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></label>
        <label className="field"><span>Till datum</span><input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></label>
      </div>
      <div className="category-create"><input value={newCategory} maxLength={40} onChange={(event) => setNewCategory(event.target.value)} placeholder="Ny egen kategori" /><button className="button button-secondary button-small" type="button" onClick={createCategory}>Skapa kategori</button></div>
    </section>
    <section className="panel results-panel">
      <div className="panel-heading"><div><h2>{archivedView ? "Arkiverade ärenden" : "Diarieträffar"}</h2><p className="panel-note">Pågående ärenden visas först. Ett ärende kan ha flera kategorier.</p></div></div>
      {filtered.length === 0 ? <div className="empty">Inga ärenden matchar filtret.</div> : <div className="table-wrap"><table className="results-table"><thead><tr>{showMunicipality && <th>Kommun</th>}<th>Status</th><th>Ärende</th><th>Datum</th><th>Handlingar</th><th>Kategorier</th><th><span className="sr-only">Åtgärder</span></th></tr></thead><tbody>{filtered.map((row) => {
        const kind = caseStatusKind(row.status);
        return <tr key={row.id}>{showMunicipality && <td><Link className="municipality-link" href={`/municipalities/${row.municipalityId}`}>{row.municipalityName}</Link></td>}<td><span className={`case-status case-status-${kind}`}>{caseStatusLabel(row.status)}</span></td><td className="result-title"><Link href={`/records/${row.id}`}>{row.diaryNumber ?? "Dnr saknas"}</Link><strong>{row.title}</strong><span>{confidenceLabel(row.confidence)}</span></td><td>{formatDate(row.registeredDate)}</td><td>{row.documentCount}</td><td><div className="category-chips">{row.categoryIds.map((id) => { const item = categories.find((candidate) => candidate.id === id); return item ? <span className="category-chip" key={id}>{item.name}</span> : null; })}</div></td><td className="result-actions"><details className="tag-picker"><summary>Hantera</summary><div className="tag-picker-menu"><strong>Kategorier</strong>{categories.map((item) => { const selected = row.categoryIds.includes(item.id); return <button type="button" className={`category-option ${selected ? "selected" : ""}`} key={item.id} onClick={() => updateRecord(row.id, { categoryIds: selected ? row.categoryIds.filter((id) => id !== item.id) : [...row.categoryIds, item.id] })}>{selected ? "✓" : "+"} {item.name}</button>; })}<label className="active-tower-toggle"><input type="checkbox" checked={row.operationalStatus === "active"} onChange={(event) => updateRecord(row.id, { operationalStatus: event.target.checked ? "active" : null })} /> Aktivt kyltorn på kartan</label><button className="archive-action" type="button" onClick={() => updateRecord(row.id, { archived: !archivedView })}>{archivedView ? "Återställ" : "Arkivera"}</button></div></details></td></tr>;
      })}</tbody></table></div>}
    </section>
  </>;
}
