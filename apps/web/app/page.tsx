import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { hasSession } from "../lib/auth";
import { DashboardClient } from "../components/dashboard-client";
import { STOCKHOLM_COUNTY_MUNICIPALITIES } from "@kyltornet/core";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  if (!(await hasSession(await cookies()))) redirect("/login");
  const municipalities = STOCKHOLM_COUNTY_MUNICIPALITIES.map((municipality) => ({ id: municipality.id, name: municipality.name, watchId: municipality.id === "stockholm" ? "stockholm-webbdiarium" : `manual-${municipality.id}`, enabled: municipality.id === "stockholm", automated: municipality.id === "stockholm", intervalDays: 7, status: municipality.id === "stockholm" ? "Källa redo" : "Manuell källa" }));
  return <main className="shell"><header className="topbar"><div className="brand"><span className="brand-mark">K</span><span>Kyltorn</span></div><span className="topbar-meta">Senast synkad: väntar på första körning</span></header><div className="content"><DashboardClient initialEmail={process.env.ALERT_EMAIL ?? ""} initialInterval={7} initialMunicipalities={municipalities} /></div></main>;
}
