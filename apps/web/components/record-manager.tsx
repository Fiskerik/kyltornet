"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CategoryItem } from "../lib/record-data";

export function RecordManager({ recordId, initialCategories, initialSelected, initialArchived, initialOperationalStatus }: { recordId: string; initialCategories: CategoryItem[]; initialSelected: string[]; initialArchived: boolean; initialOperationalStatus: string | null }) {
  const router = useRouter();
  const [categories, setCategories] = useState(initialCategories);
  const [selected, setSelected] = useState(initialSelected);
  const [archived, setArchived] = useState(initialArchived);
  const [operationalStatus, setOperationalStatus] = useState(initialOperationalStatus);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  async function patch(change: Record<string, unknown>) {
    setMessage("Sparar…");
    const response = await fetch(`/api/records/${recordId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(change) });
    const payload = await response.json() as { error?: string };
    setMessage(response.ok ? "Sparat" : payload.error ?? "Kunde inte spara");
    if (response.ok) router.refresh();
    return response.ok;
  }
  async function toggleCategory(id: string) {
    const next = selected.includes(id) ? selected.filter((value) => value !== id) : [...selected, id];
    setSelected(next);
    if (!(await patch({ categoryIds: next }))) setSelected(selected);
  }
  async function createCategory() {
    if (!name.trim()) return;
    const response = await fetch("/api/categories", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
    const payload = await response.json() as { category?: CategoryItem; error?: string };
    if (response.ok && payload.category) { setCategories((items) => [...items, payload.category!]); setName(""); setMessage("Kategorin skapades"); }
    else setMessage(payload.error ?? "Kunde inte skapa kategorin");
  }
  return <section className="panel record-manager">
    <div className="panel-heading"><div><h2>Hantera ärendet</h2><p className="panel-note">Kategorisera, arkivera eller markera ett verifierat aktivt kyltorn.</p></div><span className="status" role="status">{message}</span></div>
    <div className="category-options">{categories.map((category) => <button type="button" className={`category-option ${selected.includes(category.id) ? "selected" : ""}`} key={category.id} onClick={() => toggleCategory(category.id)}>{selected.includes(category.id) ? "✓" : "+"} {category.name}</button>)}</div>
    <div className="category-create"><input maxLength={40} value={name} onChange={(event) => setName(event.target.value)} placeholder="Ny egen kategori" /><button className="button button-secondary button-small" type="button" onClick={createCategory}>Skapa</button></div>
    <label className="active-tower-toggle"><input type="checkbox" checked={operationalStatus === "active"} onChange={async (event) => { const next = event.target.checked ? "active" : null; setOperationalStatus(next); if (!(await patch({ operationalStatus: next }))) setOperationalStatus(operationalStatus); }} /> Aktivt kyltorn (grön kartmarkör)</label>
    <button className="button button-secondary archive-button" type="button" onClick={async () => { const next = !archived; if (await patch({ archived: next })) setArchived(next); }}>{archived ? "Återställ från arkivet" : "Arkivera ärendet"}</button>
  </section>;
}
