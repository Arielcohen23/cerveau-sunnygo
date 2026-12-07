"use client";
import { useState, useTransition } from "react";
import { synchroniserMaintenant, type EtatAction } from "@/app/(app)/actions";

export function BoutonSynchro() {
  const [enCours, demarrer] = useTransition();
  const [etat, setEtat] = useState<EtatAction | null>(null);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <button
        type="button"
        onClick={() => demarrer(async () => setEtat(await synchroniserMaintenant()))}
        disabled={enCours}
        style={{
          height: 34, borderRadius: 9, border: "1px solid var(--bord-sombre)", background: "transparent", color: "#fff",
          fontFamily: "var(--titre)", fontSize: 12, fontWeight: 600, cursor: enCours ? "wait" : "pointer",
        }}
      >
        {enCours ? "Synchronisation… (1 min)" : "Synchroniser maintenant"}
      </button>
      {etat && (
        <span role="status" style={{ fontSize: 12, color: etat.ok ? "#c9d2f0" : "#ffb4ab", lineHeight: 1.4 }}>{etat.message}</span>
      )}
    </div>
  );
}
