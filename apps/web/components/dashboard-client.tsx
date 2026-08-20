"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { INTERVAL_OPTIONS } from "@kyltornet/core";

type Municipality = { id: string; name: string; enabled: boolean; automated: boolean; intervalDays: number; status: string; watchId?: string };

export function DashboardClient({ initialEmail, initialInterval, initialMunicipalities }: { initialEmail: string; initialInterval: number; initialMunicipalities: Municipality[] }) {
  const [email, setEmail] = useState(initialEmail);
  const [defaultInterval, setDefaultInterval] = useState(initialInterval);
  const [municipalities, setMunicipalities] = useState(initialMunicipalities);
  const [message, setMessage] = useState("");
  const [running, setRunning] = useState(false);
  const [latestStatus, setLatestStatus] = useState("Väntar på första körning");
  const activeCount = useMemo(() => municipalities.filter((item) => item.enabled).length, [municipalities]);

  useEffect(() => {
    fetch("/api/settings")
      .then(async (response) => response.ok ? response.json() : null)
      .then((result) => {
        if (!result) return;
        if (result.latestRun) {
          setLatestStatus(result.latestRun.status === "succeeded"
            ? `${result.latestRun.discoveredCount ?? 0} träffar senast`
            : result.latestRun.status === "failed" ? "Senaste körningen misslyckades" : "Körning pågår");
        }
        if (result.settings?.alertEmail) setEmail(result.settings.alertEmail);
        if (result.settings?.defaultIntervalDays) setDefaultInterval(result.settings.defaultIntervalDays);
        if (Array.isArray(result.municipalities)) {
          setMunicipalities(result.municipalities.map((row: { municipality: { id: string; name: string }; source: { kind: string; enabled: boolean } | null; watch: { id: string; enabled: boolean; intervalDays: number; lastError: string | null; lastSuccessAt: string | null } | null }) => ({
            id: row.municipality.id,
            name: row.municipality.name,
            enabled: row.watch?.enabled ?? false,
            automated: Boolean(row.source && row.source.kind !== "unsupported"),
            intervalDays: row.watch?.intervalDays ?? result.settings?.defaultIntervalDays ?? 7,
            watchId: row.watch?.id,
            status: !row.source ? "Inte konfigurerad" : row.source.kind === "unsupported" ? "Manuell källa" : row.watch?.lastError ? "Fel vid senaste körning" : row.watch?.lastSuccessAt ? "Senaste körning lyckades" : row.source.enabled ? "Källa redo" : "Avstängd"
          })));
        }
      })
      .catch(() => setMessage("Kunde inte läsa inställningar"));
  }, []);

  function toggle(id: string) {
    setMunicipalities((items) => items.map((item) => item.id === id && item.automated ? { ...item, enabled: !item.enabled } : item));
  }

  async function save() {
    setMessage("Sparar…");
    const response = await fetch("/api/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ alertEmail: email, defaultIntervalDays: defaultInterval, watches: municipalities.filter((item) => item.watchId && item.automated).map(({ watchId, enabled, intervalDays }) => ({ id: watchId, enabled, intervalDays })) }) });
    const result = await response.json();
    setMessage(response.ok ? "Sparat" : (result.error ?? "Kunde inte spara"));
  }

  async function runNow() {
    if (running) return;
    setRunning(true);
    setMessage("Hämtar Stockholms diarium… Det kan ta upp till en minut.");
    try {
      const response = await fetch("/api/run", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const payload = await response.json() as { error?: string; result?: { discoveredRecords?: number; newRecords?: number; notificationWarning?: string | null } };
      if (!response.ok) {
        setMessage(payload.error ?? "Körningen misslyckades");
        return;
      }
      const discovered = payload.result?.discoveredRecords ?? 0;
      const fresh = payload.result?.newRecords ?? 0;
      const warning = payload.result?.notificationWarning ? ` ${payload.result.notificationWarning}.` : "";
      setMessage(`Klart: ${discovered} diarieträffar behandlades och ${fresh} var nya tydliga anmälningar.${warning}`);
      setLatestStatus(`${discovered} träffar senast`);
    } catch {
      setMessage("Kunde inte nå körningen. Försök igen om en stund.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <>
      <div className="hero">
        <div><p className="eyebrow">Stockholms län · kontrollpanel</p><h1>Se nya kyltorn innan de försvinner i diariet.</h1><p className="lede">Konfigurera bevakning av kommunernas synliga webbdiarieposter. Systemet gör en tyst baslinje först och mejlar därefter nya tydliga träffar.</p></div>
        <div className="hero-actions"><button className="button button-primary" disabled={running} onClick={runNow}>{running ? "Kör…" : "Kör nu"}</button><form action="/api/logout" method="post"><button className="button button-secondary" type="submit">Logga ut</button></form></div>
      </div>
      <section className="stats"><div className="stat"><div className="stat-label">Aktiva kommuner</div><div className="stat-value">{activeCount}<span style={{ color: "var(--muted)", fontSize: "1rem", fontWeight: 500 }}> / 26</span></div></div><div className="stat"><div className="stat-label">Standardintervall</div><div className="stat-value">{defaultInterval}<span style={{ color: "var(--muted)", fontSize: "1rem", fontWeight: 500 }}> dagar</span></div></div><div className="stat"><div className="stat-label">Senaste status</div><div className="stat-value" style={{ fontSize: "1.35rem" }}>{latestStatus}</div></div></section>
      <section className="panel"><div className="panel-heading"><div><h2>Bevakade kommuner</h2><p className="panel-note">Klicka på en kommun för att se hittade ärenden och handlingar. Automatisering aktiveras först när kommunens källa är verifierad.</p></div><button className="button button-primary" onClick={save}>Spara ändringar</button></div><div className="table-wrap"><table><thead><tr><th>Kommun</th><th>Aktiv</th><th>Intervall</th><th>Status</th><th><span className="sr-only">Detaljer</span></th></tr></thead><tbody>{municipalities.map((municipality) => <tr className="municipality-row" key={municipality.id}><td className="municipality-name"><Link className="municipality-link" href={`/municipalities/${municipality.id}`}>{municipality.name}</Link></td><td><button disabled={!municipality.automated} aria-label={municipality.automated ? `${municipality.enabled ? "Inaktivera" : "Aktivera"} ${municipality.name}` : `${municipality.name} saknar automatisk källa`} className={`toggle ${municipality.enabled ? "active" : ""}`} onClick={() => toggle(municipality.id)}><span /></button></td><td><select disabled={!municipality.automated} className="select" value={municipality.intervalDays} onChange={(event) => setMunicipalities((items) => items.map((item) => item.id === municipality.id ? { ...item, intervalDays: Number(event.target.value) } : item))}>{INTERVAL_OPTIONS.map((days) => <option key={days} value={days}>{days} dagar</option>)}</select></td><td><span className="status"><span className={`status-dot ${municipality.enabled ? "good" : ""}`} />{municipality.status}</span></td><td className="row-action-cell"><Link className="row-link" aria-label={`Öppna ${municipality.name}`} href={`/municipalities/${municipality.id}`}>Öppna <span aria-hidden="true">→</span></Link></td></tr>)}</tbody></table></div></section>
      <section className="panel"><div className="panel-heading"><div><h2>Notifiering</h2><p className="panel-note">Ett samlingsmejl skickas när en körning hittar nya tydliga träffar.</p></div><span className="status">{message}</span></div><div className="settings-grid"><div className="field"><label htmlFor="email">Mottagaradress</label><input id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="du@example.se" /></div><div className="field"><label htmlFor="default-interval">Standardintervall</label><select id="default-interval" className="select" value={defaultInterval} onChange={(event) => setDefaultInterval(Number(event.target.value))}>{INTERVAL_OPTIONS.map((days) => <option key={days} value={days}>{days} dagar</option>)}</select></div></div></section>
    </>
  );
}
