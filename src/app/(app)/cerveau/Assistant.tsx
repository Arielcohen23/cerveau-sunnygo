"use client";
import { useState, useTransition } from "react";
import { styleChamp } from "@/components/ui";
import { poserQuestion } from "./actions";

const SUGGESTIONS = [
  "Que dois-je faire aujourd’hui ?",
  "Quand dois-je passer ma prochaine commande d’aérothermes ?",
  "Combien de poseurs dois-je recruter, et où ?",
  "Quels chantiers regrouper en tournée ce mois-ci ?",
  "Quel est mon point bas de trésorerie et comment l’améliorer ?",
];

export function Assistant({ actif }: { actif: boolean }) {
  const [question, setQuestion] = useState("");
  const [echanges, setEchanges] = useState<{ q: string; r: string; ok: boolean }[]>([]);
  const [enCours, demarrer] = useTransition();

  const envoyer = (q: string) => {
    if (!q.trim()) return;
    setQuestion("");
    demarrer(async () => {
      const r = await poserQuestion(q);
      setEchanges((e) => [{ q, r: r.reponse, ok: r.ok }, ...e]);
    });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {!actif && <div className="encadre">L’assistant sera actif dès que la clé ANTHROPIC_API_KEY sera ajoutée dans Vercel. Les analyses ci-contre fonctionnent déjà.</div>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {SUGGESTIONS.map((s) => (
          <button key={s} type="button" disabled={!actif || enCours} onClick={() => envoyer(s)}
            style={{ minHeight: 36, padding: "6px 14px", borderRadius: 999, border: "1px solid #d3dbee", background: "#fff", color: "var(--bleu)", font: "inherit", fontSize: 14, fontWeight: 600, cursor: actif ? "pointer" : "not-allowed", textAlign: "left" }}>
            {s}
          </button>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); envoyer(question); }} style={{ display: "flex", gap: 10 }}>
        <label htmlFor="question" style={{ position: "absolute", left: -9999 }}>Votre question</label>
        <input id="question" value={question} onChange={(e) => setQuestion(e.target.value)} disabled={!actif} placeholder="Posez une question sur vos chantiers, stocks, poseurs ou trésorerie…" style={{ ...styleChamp, height: 46 }} />
        <button className="bouton" type="submit" disabled={!actif || enCours}>{enCours ? "Réflexion…" : "Envoyer"}</button>
      </form>
      {echanges.map((e, i) => (
        <div key={i} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ alignSelf: "flex-end", background: "var(--brume)", borderRadius: 14, padding: "10px 14px", fontWeight: 600, color: "var(--bleu)" }}>{e.q}</div>
          <div style={{ border: "1px solid var(--ligne)", borderRadius: 14, padding: "12px 16px", whiteSpace: "pre-wrap", lineHeight: 1.55, color: e.ok ? "var(--texte)" : "var(--rouge)" }}>{e.r}</div>
        </div>
      ))}
      <p className="note" style={{ margin: 0 }}>Le Cerveau propose des actions mais ne passe aucune commande, aucun paiement et aucune modification de masse sans validation.</p>
    </div>
  );
}
