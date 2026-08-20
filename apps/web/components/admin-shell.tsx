import Link from "next/link";
import type { ReactNode } from "react";
import { MainNavigation, type MainTab } from "./main-navigation";

export function AdminShell({ children, backHref, backLabel, activeTab }: { children: ReactNode; backHref?: string; backLabel?: string; activeTab?: MainTab }) {
  return (
    <main className="shell">
      <header className="topbar">
        <Link className="brand brand-link" href="/" aria-label="Till Kyltornets startsida">
          <span className="brand-mark">K</span>
          <span>Kyltorn</span>
        </Link>
        <div className="topbar-actions">
          {backHref && <Link className="topbar-back" href={backHref}>← {backLabel ?? "Tillbaka"}</Link>}
          <form action="/api/logout" method="post"><button className="button button-secondary button-small" type="submit">Logga ut</button></form>
        </div>
      </header>
      <MainNavigation activeTab={activeTab} />
      <div className="content detail-content">{children}</div>
    </main>
  );
}

export function DatabaseNotice({ configured, message }: { configured: boolean; message?: string }) {
  return (
    <section className="configuration-notice" role="alert">
      <span className="configuration-icon" aria-hidden="true">!</span>
      <div>
        <h1>{configured ? "Databasen kunde inte läsas" : "Databasen är inte ansluten"}</h1>
        <p>
          {configured
            ? "Kontrollera att Vercel kan nå Neon-databasen. Kyltornet skapar tabeller och grunddata automatiskt vid första anropet."
            : "Koppla en Neon-databas till projektet så att Vercel skapar DATABASE_URL. Gör sedan en ny deployment."}
        </p>
        {message && <p className="configuration-detail">{message}</p>}
        <Link className="button button-secondary inline-button" href="/">Till kontrollpanelen</Link>
      </div>
    </section>
  );
}
