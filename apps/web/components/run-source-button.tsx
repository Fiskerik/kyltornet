"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LoadingSpinner } from "./loading-spinner";

export function RunSourceButton({ sourceId, label = "Kör kommunen" }: { sourceId: string; label?: string }) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState("");
  async function run() {
    if (running) return;
    setRunning(true);
    setMessage("Hämtar diariet…");
    try {
      const response = await fetch("/api/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sourceId }) });
      const payload = await response.json() as { error?: string; result?: { discoveredRecords?: number } };
      setMessage(response.ok ? `Klart: ${payload.result?.discoveredRecords ?? 0} träffar.` : payload.error ?? "Körningen misslyckades");
      if (response.ok) router.refresh();
    } catch {
      setMessage("Kunde inte nå körningen.");
    } finally {
      setRunning(false);
    }
  }
  return <div className="run-source"><button className="button button-primary button-with-spinner" disabled={running} aria-busy={running} onClick={run}>{running && <LoadingSpinner />}<span>{running ? "Kör kommunen…" : label}</span></button>{message && <span className="action-message" role="status" aria-live="polite">{message}</span>}</div>;
}
