"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { INTERVAL_OPTIONS } from "@kyltornet/core";
import { LoadingSpinner } from "./loading-spinner";

type Municipality = { id: string; name: string; county: string; enabled: boolean; automated: boolean; intervalDays: number; status: string; watchId?: string };
type MunicipalitySortKey = "name" | "county" | "enabled" | "intervalDays" | "status";
type MunicipalityTableRow =
  | { type: "municipality"; municipality: Municipality }
  | { type: "stockholm-group"; municipality: Municipality };
type DashboardPreferences = {
  nameFilter: string;
  countyFilter: string;
  activeFilter: "all" | "active" | "inactive";
  intervalFilter: "all" | "1" | "3" | "7" | "14" | "30";
  statusFilter: string;
  sortKey: MunicipalitySortKey;
  sortDirection: "asc" | "desc";
};

const sortableHeaderStyle = { display: "inline-flex", alignItems: "center", gap: ".35rem", padding: 0, border: 0, color: "inherit", background: "transparent", font: "inherit", fontWeight: 800, letterSpacing: "inherit", textTransform: "inherit" } as const;
const columnFilterStyle = { width: "100%", minWidth: "6rem", marginTop: ".55rem", padding: ".38rem .45rem", border: "1px solid var(--line)", borderRadius: ".5rem", color: "var(--ink)", background: "white", fontSize: ".75rem", fontWeight: 500, letterSpacing: "normal", textTransform: "none" } as const;
const limitedCoverageIds = new Set(["boras", "eskilstuna", "halmstad", "norrkoping", "vasteras"]);
const stockholmCounty = "Stockholms län";

export function DashboardClient({ initialEmail, initialInterval, initialMunicipalities }: { initialEmail: string; initialInterval: number; initialMunicipalities: Municipality[] }) {
  const [email, setEmail] = useState(initialEmail);
  const [defaultInterval, setDefaultInterval] = useState(initialInterval);
  const [municipalities, setMunicipalities] = useState(initialMunicipalities);
  const [message, setMessage] = useState("");
  const [running, setRunning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [latestStatus, setLatestStatus] = useState("Väntar på första körning");
  const [nameFilter, setNameFilter] = useState("");
  const [countyFilter, setCountyFilter] = useState("all");
  const [activeFilter, setActiveFilter] = useState("all");
  const [intervalFilter, setIntervalFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortKey, setSortKey] = useState<MunicipalitySortKey>("name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [stockholmExpanded, setStockholmExpanded] = useState(false);
  const activeCount = useMemo(() => municipalities.filter((item) => item.enabled).length, [municipalities]);
  const municipalityStatuses = useMemo(() => [...new Set(municipalities.map((item) => item.status))].sort((a, b) => a.localeCompare(b, "sv")), [municipalities]);
  const counties = useMemo(() => [...new Set(municipalities.map((item) => item.county))].sort((a, b) => a.localeCompare(b, "sv")), [municipalities]);
  const visibleMunicipalities = useMemo(() => {
    const normalizedName = nameFilter.trim().toLocaleLowerCase("sv-SE");
    const stockholmGroupMatchesName = stockholmCounty.toLocaleLowerCase("sv-SE").includes(normalizedName);
    const filtered = municipalities.filter((item) => (!normalizedName || item.name.toLocaleLowerCase("sv-SE").includes(normalizedName) || (item.county === stockholmCounty && stockholmGroupMatchesName))
      && (countyFilter === "all" || item.county === countyFilter)
      && (activeFilter === "all" || item.enabled === (activeFilter === "active"))
      && (intervalFilter === "all" || item.intervalDays === Number(intervalFilter))
      && (statusFilter === "all" || item.status === statusFilter));
    const factor = sortDirection === "asc" ? 1 : -1;
    return [...filtered].sort((left, right) => {
      const comparison = sortKey === "name" ? left.name.localeCompare(right.name, "sv")
        : sortKey === "county" ? left.county.localeCompare(right.county, "sv")
        : sortKey === "enabled" ? Number(left.enabled) - Number(right.enabled)
        : sortKey === "intervalDays" ? left.intervalDays - right.intervalDays
        : left.status.localeCompare(right.status, "sv");
      return comparison * factor || left.name.localeCompare(right.name, "sv");
    });
  }, [municipalities, nameFilter, countyFilter, activeFilter, intervalFilter, statusFilter, sortKey, sortDirection]);
  const stockholmMunicipalities = useMemo(() => municipalities.filter((item) => item.county === stockholmCounty), [municipalities]);
  const visibleStockholmMunicipalities = useMemo(() => visibleMunicipalities.filter((item) => item.county === stockholmCounty), [visibleMunicipalities]);
  const stockholmSummary = useMemo(() => {
    const total = stockholmMunicipalities.length;
    const active = stockholmMunicipalities.filter((item) => item.enabled).length;
    const automated = stockholmMunicipalities.filter((item) => item.automated).length;
    const errors = stockholmMunicipalities.filter((item) => item.status === "Fel vid senaste körning").length;
    const intervals = [...new Set(stockholmMunicipalities.map((item) => item.intervalDays))];
    const intervalLabel = intervals.length === 1 ? `${intervals[0]} dagar` : "Varierar";
    const status = errors > 0
      ? `${errors} ${errors === 1 ? "källa har" : "källor har"} fel`
      : `${automated} av ${total} har automatisk källa`;

    return { active, automated, errors, intervalLabel, status, total };
  }, [stockholmMunicipalities]);
  const visibleTableRows = useMemo<MunicipalityTableRow[]>(() => {
    const rows: MunicipalityTableRow[] = visibleMunicipalities
      .filter((item) => item.county !== stockholmCounty)
      .map((municipality) => ({ type: "municipality", municipality }));

    if (visibleStockholmMunicipalities.length === 0) return rows;

    const groupMunicipality: Municipality = {
      id: "stockholms-lan",
      name: stockholmCounty,
      county: stockholmCounty,
      enabled: stockholmSummary.active > 0,
      automated: stockholmSummary.automated > 0,
      intervalDays: stockholmMunicipalities.length > 0 ? Math.min(...stockholmMunicipalities.map((item) => item.intervalDays)) : defaultInterval,
      status: stockholmSummary.status
    };
    rows.push({ type: "stockholm-group", municipality: groupMunicipality });

    const factor = sortDirection === "asc" ? 1 : -1;
    return rows.sort((left, right) => {
      const leftMunicipality = left.municipality;
      const rightMunicipality = right.municipality;
      const comparison = sortKey === "name" ? leftMunicipality.name.localeCompare(rightMunicipality.name, "sv")
        : sortKey === "county" ? leftMunicipality.county.localeCompare(rightMunicipality.county, "sv")
        : sortKey === "enabled" ? Number(leftMunicipality.enabled) - Number(rightMunicipality.enabled)
        : sortKey === "intervalDays" ? leftMunicipality.intervalDays - rightMunicipality.intervalDays
        : leftMunicipality.status.localeCompare(rightMunicipality.status, "sv");
      return comparison * factor || leftMunicipality.name.localeCompare(rightMunicipality.name, "sv");
    });
  }, [defaultInterval, sortDirection, sortKey, stockholmMunicipalities, stockholmSummary, visibleMunicipalities, visibleStockholmMunicipalities]);

  function sortMunicipalities(key: MunicipalitySortKey) {
    if (sortKey === key) setSortDirection((current) => current === "asc" ? "desc" : "asc");
    else {
      setSortKey(key);
      setSortDirection("asc");
    }
  }

  function sortIndicator(key: MunicipalitySortKey) {
    return sortKey === key ? (sortDirection === "asc" ? "↑" : "↓") : "↕";
  }

  function municipalityRow(municipality: Municipality, nested = false) {
    return <tr className={`municipality-row${nested ? " municipality-child-row" : ""}`} key={municipality.id}>
      <td className="municipality-name"><Link className="municipality-link" href={`/municipalities/${municipality.id}`}>{municipality.name}</Link></td>
      <td>{municipality.county}</td>
      <td><button disabled={!municipality.automated} aria-label={municipality.automated ? `${municipality.enabled ? "Inaktivera" : "Aktivera"} ${municipality.name}` : `${municipality.name} saknar automatisk källa`} className={`toggle ${municipality.enabled ? "active" : ""}`} onClick={() => toggle(municipality.id)}><span /></button></td>
      <td><select disabled={!municipality.automated} className="select" value={municipality.intervalDays} onChange={(event) => setMunicipalities((items) => items.map((item) => item.id === municipality.id ? { ...item, intervalDays: Number(event.target.value) } : item))}>{INTERVAL_OPTIONS.map((days) => <option key={days} value={days}>{days} dagar</option>)}</select></td>
      <td><span className="status"><span className={`status-dot ${municipality.enabled ? "good" : ""}`} />{municipality.status}</span></td>
      <td className="row-action-cell"><Link className="row-link" aria-label={`Öppna ${municipality.name}`} href={`/municipalities/${municipality.id}`}>Öppna <span aria-hidden="true">→</span></Link></td>
    </tr>;
  }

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
        const preferences = result.settings?.dashboardPreferences as Partial<DashboardPreferences> | undefined;
        if (preferences) {
          if (typeof preferences.nameFilter === "string") setNameFilter(preferences.nameFilter);
          if (typeof preferences.countyFilter === "string") setCountyFilter(preferences.countyFilter);
          if (preferences.activeFilter === "all" || preferences.activeFilter === "active" || preferences.activeFilter === "inactive") setActiveFilter(preferences.activeFilter);
          if (typeof preferences.intervalFilter === "string" && ["all", "1", "3", "7", "14", "30"].includes(preferences.intervalFilter)) setIntervalFilter(preferences.intervalFilter as DashboardPreferences["intervalFilter"]);
          if (typeof preferences.statusFilter === "string") setStatusFilter(preferences.statusFilter);
          if (preferences.sortKey === "name" || preferences.sortKey === "county" || preferences.sortKey === "enabled" || preferences.sortKey === "intervalDays" || preferences.sortKey === "status") setSortKey(preferences.sortKey);
          if (preferences.sortDirection === "asc" || preferences.sortDirection === "desc") setSortDirection(preferences.sortDirection);
        }
        if (Array.isArray(result.municipalities)) {
          setMunicipalities(result.municipalities.map((row: { municipality: { id: string; name: string; county: string }; source: { kind: string; enabled: boolean } | null; watch: { id: string; enabled: boolean; intervalDays: number; lastError: string | null; lastSuccessAt: string | null } | null }) => ({
            id: row.municipality.id,
            name: row.municipality.name,
            county: row.municipality.county,
            enabled: row.watch?.enabled ?? false,
            automated: Boolean(row.source && row.source.kind !== "unsupported"),
            intervalDays: row.watch?.intervalDays ?? result.settings?.defaultIntervalDays ?? 7,
            watchId: row.watch?.id,
            status: !row.source ? "Inte konfigurerad" : row.source.kind === "unsupported" ? "Manuell källa" : row.watch?.lastError ? "Fel vid senaste körning" : row.watch?.lastSuccessAt ? `Senaste körning lyckades${limitedCoverageIds.has(row.municipality.id) ? " · begränsad täckning" : ""}` : row.source.enabled ? limitedCoverageIds.has(row.municipality.id) ? "Källa redo · begränsad täckning" : "Källa redo" : "Avstängd"
          })));
        }
      })
      .catch(() => setMessage("Kunde inte läsa inställningar"));
  }, []);

  function toggle(id: string) {
    setMunicipalities((items) => items.map((item) => item.id === id && item.automated ? { ...item, enabled: !item.enabled } : item));
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setMessage("Sparar…");
    try {
      const response = await fetch("/api/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({
        alertEmail: email,
        defaultIntervalDays: defaultInterval,
        dashboardPreferences: { nameFilter, countyFilter, activeFilter, intervalFilter, statusFilter, sortKey, sortDirection },
        watches: municipalities.filter((item) => item.watchId && item.automated).map(({ watchId, enabled, intervalDays }) => ({ id: watchId, enabled, intervalDays }))
      }) });
      const result = await response.json() as { error?: string };
      if (response.ok) {
        setMessage("Sparat");
      } else setMessage(result.error ?? "Kunde inte spara");
    } catch {
      setMessage("Kunde inte spara inställningarna. Försök igen.");
    } finally {
      setSaving(false);
    }
  }

  async function runNow() {
    if (running) return;
    setRunning(true);
    setMessage("Hämtar alla aktiva kommuners diarier… Det kan ta några minuter.");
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
        <div><p className="eyebrow">Sverige · kontrollpanel</p><h1>Se nya kyltorn innan de försvinner i diariet.</h1><p className="lede">Konfigurera bevakning av kommunernas synliga webbdiarieposter. Systemet gör en tyst baslinje först och mejlar därefter nya tydliga träffar.</p></div>
        <div className="hero-actions"><button className="button button-primary button-with-spinner" disabled={running} aria-busy={running} onClick={runNow}>{running && <LoadingSpinner />}<span>{running ? "Kör alla…" : "Kör alla nu"}</span></button></div>
      </div>
      <section className="stats"><div className="stat"><div className="stat-label">Aktiva bevakningar</div><div className="stat-value">{activeCount}<span style={{ color: "var(--muted)", fontSize: "1rem", fontWeight: 500 }}> / {municipalities.length}</span></div></div><div className="stat"><div className="stat-label">Standardintervall</div><div className="stat-value">{defaultInterval}<span style={{ color: "var(--muted)", fontSize: "1rem", fontWeight: 500 }}> dagar</span></div></div><div className="stat"><div className="stat-label">Senaste status</div><div className="stat-value" style={{ fontSize: "1.35rem" }}>{latestStatus}</div></div></section>
      <section className="panel">
        <div className="panel-heading"><div><h2>Urval av kommuner och myndigheter</h2><p className="panel-note">Kör alla nu söker i samtliga aktiverade källor. Klicka på en rubrik för att sortera och använd fälten under rubrikerna för att filtrera. {visibleMunicipalities.length} av {municipalities.length} bevakningar visas.</p></div><button className="button button-primary button-with-spinner" disabled={saving} aria-busy={saving} onClick={save}>{saving && <LoadingSpinner />}<span>{saving ? "Sparar…" : "Spara ändringar"}</span></button></div>
        <div className="table-wrap"><table><thead><tr>
          <th aria-sort={sortKey === "name" ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}><button type="button" style={sortableHeaderStyle} onClick={() => sortMunicipalities("name")}>Kommun/myndighet <span aria-hidden="true">{sortIndicator("name")}</span></button><input aria-label="Filtrera på kommun eller myndighet" style={columnFilterStyle} value={nameFilter} onChange={(event) => setNameFilter(event.target.value)} placeholder="Filtrera…" /></th>
          <th aria-sort={sortKey === "county" ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}><button type="button" style={sortableHeaderStyle} onClick={() => sortMunicipalities("county")}>Län <span aria-hidden="true">{sortIndicator("county")}</span></button><select aria-label="Filtrera på län" style={columnFilterStyle} value={countyFilter} onChange={(event) => setCountyFilter(event.target.value)}><option value="all">Alla län</option>{counties.map((county) => <option key={county} value={county}>{county}</option>)}</select></th>
          <th aria-sort={sortKey === "enabled" ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}><button type="button" style={sortableHeaderStyle} onClick={() => sortMunicipalities("enabled")}>Aktiv <span aria-hidden="true">{sortIndicator("enabled")}</span></button><select aria-label="Filtrera på aktiv bevakning" style={columnFilterStyle} value={activeFilter} onChange={(event) => setActiveFilter(event.target.value)}><option value="all">Alla</option><option value="active">Aktiva</option><option value="inactive">Inaktiva</option></select></th>
          <th aria-sort={sortKey === "intervalDays" ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}><button type="button" style={sortableHeaderStyle} onClick={() => sortMunicipalities("intervalDays")}>Intervall <span aria-hidden="true">{sortIndicator("intervalDays")}</span></button><select aria-label="Filtrera på intervall" style={columnFilterStyle} value={intervalFilter} onChange={(event) => setIntervalFilter(event.target.value)}><option value="all">Alla</option>{INTERVAL_OPTIONS.map((days) => <option key={days} value={days}>{days} dagar</option>)}</select></th>
          <th aria-sort={sortKey === "status" ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}><button type="button" style={sortableHeaderStyle} onClick={() => sortMunicipalities("status")}>Status <span aria-hidden="true">{sortIndicator("status")}</span></button><select aria-label="Filtrera på källstatus" style={columnFilterStyle} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">Alla statusar</option>{municipalityStatuses.map((item) => <option key={item} value={item}>{item}</option>)}</select></th>
          <th><span className="sr-only">Detaljer</span></th>
        </tr></thead><tbody>{visibleMunicipalities.length === 0 ? <tr><td colSpan={6}><div className="empty">Inga kommuner matchar filtren.</div></td></tr> : visibleTableRows.flatMap((row) => {
          if (row.type === "municipality") return [municipalityRow(row.municipality)];

          const groupRow = <tr className="municipality-group-row" key="stockholms-lan-group">
            <td className="municipality-name">
              <button
                type="button"
                className="municipality-group-toggle"
                aria-expanded={stockholmExpanded}
                onClick={() => setStockholmExpanded((current) => !current)}
              >
                <span className="municipality-group-chevron" aria-hidden="true">{stockholmExpanded ? "▾" : "▸"}</span>
                <span><strong>Stockholms län</strong><small>{stockholmSummary.total} kommuner{visibleStockholmMunicipalities.length !== stockholmSummary.total ? ` · ${visibleStockholmMunicipalities.length} matchar filtret` : ""}</small></span>
              </button>
            </td>
            <td>Stockholms län</td>
            <td><span className="municipality-group-count"><strong>{stockholmSummary.active}</strong> av {stockholmSummary.total}</span></td>
            <td><span className="municipality-group-meta">{stockholmSummary.intervalLabel}</span></td>
            <td><span className="status"><span className={`status-dot ${stockholmSummary.active > 0 && stockholmSummary.errors === 0 ? "good" : ""}`} />{stockholmSummary.status}</span></td>
            <td className="row-action-cell"><button type="button" className="row-link municipality-group-action" aria-expanded={stockholmExpanded} onClick={() => setStockholmExpanded((current) => !current)}>{stockholmExpanded ? "Dölj" : "Visa"} <span aria-hidden="true">{stockholmExpanded ? "↑" : "↓"}</span></button></td>
          </tr>;

          return stockholmExpanded
            ? [groupRow, ...visibleStockholmMunicipalities.map((municipality) => municipalityRow(municipality, true))]
            : [groupRow];
        })}</tbody></table></div>
      </section>
      <section className="panel"><div className="panel-heading"><div><h2>Notifiering</h2><p className="panel-note">Ett samlingsmejl skickas när en körning hittar nya tydliga träffar.</p></div><span className="status" role="status" aria-live="polite">{message}</span></div><div className="settings-grid"><div className="field"><label htmlFor="email">Mottagaradress</label><input id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="du@example.se" /></div><div className="field"><label htmlFor="default-interval">Standardintervall</label><select id="default-interval" className="select" value={defaultInterval} onChange={(event) => setDefaultInterval(Number(event.target.value))}>{INTERVAL_OPTIONS.map((days) => <option key={days} value={days}>{days} dagar</option>)}</select></div></div></section>
    </>
  );
}
