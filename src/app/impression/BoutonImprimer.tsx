"use client";

export function BoutonImprimer() {
  return (
    <div className="non-imprime" style={{ display: "flex", gap: 10, justifyContent: "flex-end", padding: "16px 24px 0", maxWidth: 820, margin: "0 auto" }}>
      <button className="bouton" onClick={() => window.print()}>Imprimer / enregistrer en PDF</button>
    </div>
  );
}
