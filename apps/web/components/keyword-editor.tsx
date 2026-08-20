"use client";

import { useState } from "react";

export function KeywordEditor({ keywords, onChange }: { keywords: string[]; onChange: (keywords: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  function addKeyword() {
    const keyword = draft.trim().replace(/\s+/g, " ");
    if (keyword.length < 2 || keyword.length > 80) {
      setError("Sökordet måste vara mellan 2 och 80 tecken.");
      return;
    }
    const normalized = keyword.toLocaleLowerCase("sv-SE");
    if (keywords.some((item) => item.toLocaleLowerCase("sv-SE") === normalized)) {
      setError("Sökordet finns redan.");
      return;
    }
    if (keywords.length >= 20) {
      setError("Du kan ha högst 20 aktiva sökord.");
      return;
    }
    onChange([...keywords, keyword]);
    setDraft("");
    setError("");
  }

  function removeKeyword(keyword: string) {
    if (keyword.toLocaleLowerCase("sv-SE") === "kyltorn") return;
    onChange(keywords.filter((item) => item !== keyword));
    setError("");
  }

  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: ".5rem", marginBottom: ".8rem" }}>
        {keywords.map((keyword) => (
          <span key={keyword} style={{ display: "inline-flex", alignItems: "center", gap: ".35rem", padding: ".42rem .65rem", borderRadius: "999px", background: "var(--wash)", color: "var(--ink)", fontSize: ".9rem", fontWeight: 700 }}>
            {keyword}
            {keyword.toLocaleLowerCase("sv-SE") === "kyltorn" ? <span title="Obligatoriskt standardsökord" aria-label="Obligatoriskt standardsökord">·</span> : <button type="button" aria-label={`Ta bort sökordet ${keyword}`} onClick={() => removeKeyword(keyword)} style={{ border: 0, background: "transparent", color: "inherit", cursor: "pointer", padding: 0, fontSize: "1.1rem", lineHeight: 1 }}>×</button>}
          </span>
        ))}
      </div>
      <div style={{ display: "flex", gap: ".6rem", alignItems: "flex-start", flexWrap: "wrap" }}>
        <input aria-label="Nytt sökord" value={draft} onChange={(event) => { setDraft(event.target.value); setError(""); }} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addKeyword(); } }} placeholder="Lägg till separat sökord…" style={{ flex: "1 1 18rem" }} />
        <button className="button button-secondary" type="button" onClick={addKeyword}>Lägg till</button>
      </div>
      <p className="panel-note" style={{ marginTop: ".6rem" }}>Varje sökord söks separat i aktiverade källor. Standardsökordet kyltorn är obligatoriskt. {keywords.length}/20 aktiva.</p>
      {error ? <p role="alert" style={{ color: "var(--danger, #b42318)", marginTop: ".5rem" }}>{error}</p> : null}
    </div>
  );
}
