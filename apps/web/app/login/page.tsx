import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { hasSession } from "../../lib/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await hasSession(await cookies())) redirect("/");
  const params = await searchParams;
  return (
    <main className="login-shell">
      <section className="login-card">
        <p className="eyebrow">Kyltorn · admin</p>
        <h1>Logga in</h1>
        <p className="lede">Konfigurera kommuner, intervall och mottagaradress.</p>
        {params.error ? <p className="error">Fel lösenord eller saknad serverkonfiguration.</p> : null}
        <form action="/api/login" method="post" style={{ display: "grid", gap: "1rem", marginTop: "1.5rem" }}>
          <div className="field">
            <label htmlFor="password">Adminlösenord</label>
            <input id="password" name="password" type="password" autoComplete="current-password" required />
          </div>
          <button className="button button-primary" type="submit">Logga in</button>
        </form>
      </section>
    </main>
  );
}
