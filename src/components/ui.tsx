import Link from "next/link";

/** Petits composants partagés par les pages du Cerveau. */

export function Entete({ surTitre, titre, action }: { surTitre?: React.ReactNode; titre: string; action?: React.ReactNode }) {
  return (
    <header className="entete" style={{ display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "space-between", alignItems: "flex-end" }}>
      <div>
        {surTitre && <div className="sur-titre">{surTitre}</div>}
        <h1>{titre}</h1>
      </div>
      {action}
    </header>
  );
}

export function Puces({ options, actif, lien }: { options: { valeur: string | null; libelle: string }[]; actif: string | null; lien: (v: string | null) => string }) {
  return (
    <nav aria-label="Filtres" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {options.map((o) => {
        const on = (actif ?? null) === o.valeur;
        return (
          <Link
            key={o.valeur ?? "tous"}
            href={lien(o.valeur)}
            aria-current={on ? "true" : undefined}
            style={{
              display: "inline-flex", alignItems: "center", height: 36, padding: "0 14px", borderRadius: 999, textDecoration: "none",
              fontFamily: "var(--titre)", fontSize: 13, fontWeight: 600,
              background: on ? "var(--bleu)" : "#fff", color: on ? "#fff" : "var(--bleu)", border: `1px solid ${on ? "var(--bleu)" : "#d3dbee"}`,
            }}
          >
            {o.libelle}
          </Link>
        );
      })}
    </nav>
  );
}

export function Kpi({ libelle, valeur, detail, couleur }: { libelle: string; valeur: React.ReactNode; detail?: React.ReactNode; couleur?: string }) {
  return (
    <div className="carte kpi">
      <div className="libelle">{libelle}</div>
      <div className="valeur" style={couleur ? { color: couleur } : undefined}>{valeur}</div>
      {detail && <div className="detail">{detail}</div>}
    </div>
  );
}

export function Badge({ type, children }: { type: "critique" | "haute" | "moyenne" | "info" | "ok"; children: React.ReactNode }) {
  return <span className={`badge ${type}`}>{children}</span>;
}

export const styleChamp: React.CSSProperties = {
  height: 40, border: "1px solid #d3dbee", borderRadius: 10, padding: "0 12px", font: "inherit", fontSize: 15, width: "100%", background: "#fff",
};
export const styleEtiquette: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 6, fontWeight: 600, fontSize: 14, flex: "1 1 180px", minWidth: 0 };
