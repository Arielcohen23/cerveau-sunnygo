import { BoutonAction } from "@/components/Formulaire";
import { requete } from "@/lib/db";
import { statutAlerte, tacheDepuisAlerte } from "../taches/actions";
import { fmtDate, fmtEuros } from "@/lib/format";

type Alerte = {
  id: string;
  criticite: string;
  code_regle: string;
  probleme: string;
  cause: string | null;
  impact_operationnel: string | null;
  impact_financier: string | null;
  solution: string | null;
  responsable: string | null;
  date_limite: string | null;
  tache: boolean;
};

const TYPES: Record<string, string> = {
  RUPTURE_PREVUE: "Rupture",
  COMMANDE_A_LANCER: "Commande",
  AUCUNE_EQUIPE: "Poseurs",
  J7_PREREQUIS: "Chantier",
  INFO_POSEUR: "Poseur",
};

export default async function Alertes({ searchParams }: { searchParams: Promise<{ criticite?: string; responsable?: string }> }) {
  const { criticite, responsable } = await searchParams;
  const alertes = await requete<Alerte>(
    `select id, criticite, code_regle, probleme, cause, impact_operationnel, impact_financier, solution, responsable,
            to_char(date_limite,'YYYY-MM-DD') date_limite,
            exists (select 1 from taches t where t.alerte_id = alertes.id and t.colonne <> 'fait') tache
     from alertes where statut = 'ouverte'
       and ($1::text is null or criticite = $1) and ($2::text is null or responsable = $2)
     order by case criticite when 'critique' then 0 when 'haute' then 1 when 'moyenne' then 2 else 3 end, date_limite nulls last`,
    [criticite ?? null, responsable ?? null],
  );

  const filtre = (cle: "criticite" | "responsable", v: string | null) => {
    const p = new URLSearchParams();
    const c = cle === "criticite" ? v : criticite;
    const r = cle === "responsable" ? v : responsable;
    if (c) p.set("criticite", c);
    if (r) p.set("responsable", r);
    const s = p.toString();
    return s ? `?${s}` : "/alertes";
  };
  const puce = (actif: boolean) => ({
    display: "inline-flex", alignItems: "center", height: 36, padding: "0 14px", borderRadius: 999, textDecoration: "none",
    fontFamily: "var(--titre)", fontSize: 13, fontWeight: 600,
    background: actif ? "var(--bleu)" : "#fff", color: actif ? "#fff" : "var(--bleu)", border: `1px solid ${actif ? "var(--bleu)" : "#d3dbee"}`,
  });

  return (
    <>
      <header className="entete">
        <div className="sur-titre">Recalculées après chaque synchronisation · {alertes.length} alerte{alertes.length > 1 ? "s" : ""} ouverte{alertes.length > 1 ? "s" : ""}</div>
        <h1>Alertes</h1>
      </header>

      <nav aria-label="Filtres" style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {[null, "critique", "haute", "moyenne"].map((c) => (
            <a key={c ?? "toutes"} href={filtre("criticite", c)} style={puce((criticite ?? null) === c)}>
              {c ? c[0].toUpperCase() + c.slice(1) : "Toutes"}
            </a>
          ))}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {[null, "Andy", "Ariel", "Sofiane"].map((r) => (
            <a key={r ?? "tous"} href={filtre("responsable", r)} style={puce((responsable ?? null) === r)}>{r ?? "Tous"}</a>
          ))}
        </div>
      </nav>

      <section className="carte" aria-label="Liste des alertes">
        {alertes.length === 0 && <p>Aucune alerte pour ce filtre.</p>}
        {alertes.map((a) => (
          <article className="alerte" key={a.id}>
            <div style={{ width: 110, display: "flex", flexDirection: "column", gap: 6, flex: "none" }}>
              <span className={`badge ${a.criticite}`} style={{ alignSelf: "flex-start" }}>{a.criticite}</span>
              <span className="note" style={{ fontWeight: 700, textTransform: "uppercase", letterSpacing: ".05em", color: "var(--bleu-2)" }}>
                {TYPES[a.code_regle] ?? a.code_regle}
              </span>
            </div>
            <div className="corps">
              <div className="titre">{a.probleme}</div>
              {a.cause && <div className="texte">{a.cause}</div>}
              {a.impact_operationnel && <div className="texte">{a.impact_operationnel}</div>}
              {a.impact_financier && <div className="texte">Primes CEE en jeu : {fmtEuros(Number(a.impact_financier))}</div>}
              {a.solution && <div className="texte">Action proposée : <strong>{a.solution}</strong></div>}
            </div>
            <div className="note" style={{ textAlign: "right", flex: "none" }}>
              {a.responsable}
              {a.date_limite && <><br />{fmtDate(a.date_limite)}</>}
              <div style={{ display: "flex", gap: 6, marginTop: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
                {a.tache ? <span className="badge ok">tâche créée</span> : <BoutonAction libelle="En faire une tâche" action={tacheDepuisAlerte.bind(null, a.id)} />}
                {a.code_regle === "INFO_POSEUR"
                  ? <BoutonAction secondaire libelle="Vu" action={statutAlerte.bind(null, a.id, "traitee")} />
                  : <BoutonAction secondaire libelle="Ignorer" confirmation="Ignorer cette alerte ? Elle ne reviendra pas." action={statutAlerte.bind(null, a.id, "ignoree")} />}
              </div>
            </div>
          </article>
        ))}
      </section>
    </>
  );
}
