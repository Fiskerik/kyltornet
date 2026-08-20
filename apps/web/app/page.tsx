import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { hasSession } from "../lib/auth";
import { DashboardClient } from "../components/dashboard-client";
import { STOCKHOLM_COUNTY_MUNICIPALITIES } from "@kyltornet/core";
import { AdminShell } from "../components/admin-shell";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  if (!(await hasSession(await cookies()))) redirect("/login");
  const automatedIds = new Set(["stockholm", "huddinge", "solna", "sodertalje", "varmdo"]);
  const municipalities = STOCKHOLM_COUNTY_MUNICIPALITIES.map((municipality) => ({ id: municipality.id, name: municipality.name, watchId: municipality.id === "stockholm" ? "stockholm-webbdiarium" : `manual-${municipality.id}`, enabled: automatedIds.has(municipality.id), automated: automatedIds.has(municipality.id), intervalDays: 7, status: automatedIds.has(municipality.id) ? "Källa redo" : "Manuell källa" }));
  return <AdminShell activeTab="selection"><DashboardClient initialEmail={process.env.ALERT_EMAIL ?? ""} initialInterval={7} initialMunicipalities={municipalities} /></AdminShell>;
}
