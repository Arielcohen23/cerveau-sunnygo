import Link from "next/link";
import { BoutonAction, Formulaire } from "@/components/Formulaire";
import { Entete, Puces, styleChamp, styleEtiquette } from "@/components/ui";
import { aujourdhuiParis } from "@/lib/cerveau";
import { requete } from "@/lib/db";
import { fmtDate } from "@/lib/format";
import { creerTache, deplacerTache } from "./actions";

const COLONNES: { c: string; l: string }[] = [
  { c: "urgent", l: "Urgent" },
  { c: "a_faire", l: "À faire" },
  { c: "en_attente", l: "En attente" },
  { c: "fait", l: "Fait" },
];
const COULEURS: Record<string, string> = { Andy: "#04255B", Ariel: "#162CA1", Sofiane: "#E59319", Admin: "#4A5672" };

export default async function Taches({ searchParams }: { searchParams: Promise<{ qui?: string }> }) {
  const { qui } = await searchParams;
  const aujourdhui = aujourdhuiParis();
  const taches = await requete<{ id: string; titre: string; detail: string | null; responsable: string | null; colonne: string; echeance: string | null; alerte: boolean; fait_le: string | null }>(
    `select id::text, titre, detail, responsable, colonne, to_char(echeance,'YYYY-MM-DD') echeance, alerte_id is not null alerte,
            to_char(fait_le,'YYYY-MM-DD') fait_le
     from taches where ($1::text is null or responsable = $1) and (colonne <> 'fait' or fait_le > now() - interval '14 days')
     order by echeance nulls last, cree_le`,
    [qui ?? null],
  );

  return (
    <>
      <Entete surTitre="Créées à partir des alertes ou à la main · les tâches faites disparaissent après 14 jours" titre="Tâches et actions" />
      <Puces actif={qui ?? null} lien={(v) => (v ? `?qui=${v}` : "/taches")} options={[{ valeur: null, libelle: "Tous" }, ...Object.keys(COULEURS).map((r) => ({ valeur: r, libelle: r }))]} />

      <section className="carte" aria-labelledby="t-new">
        <h2 id="t-new" style={{ marginBottom: 12 }}>Nouvelle tâche</h2>
        <Formulaire action={creerTache} bouton="Ajouter">
          <label style={{ ...styleEtiquette, flex: "3 1 300px" }}>Tâche<input name="titre" style={styleChamp} required /></label>
          <label style={styleEtiquette}>
            Pour
            <select name="responsable" style={styleChamp} defaultValue={qui ?? "Andy"}>{Object.keys(COULEURS).map((r) => <option key={r}>{r}</option>)}</select>
          </label>
          <label style={styleEtiquette}>
            Colonne
            <select name="colonne" style={styleChamp} defaultValue="a_faire">{COLONNES.slice(0, 3).map((c) => <option key={c.c} value={c.c}>{c.l}</option>)}</select>
          </label>
          <label style={styleEtiquette}>Échéance<input type="date" name="echeance" style={styleChamp} /></label>
          <label style={{ ...styleEtiquette, flexBasis: "100%" }}>Détail<input name="detail" style={styleChamp} /></label>
        </Formulaire>
      </section>

      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: 14, alignItems: "start" }} aria-label="Tableau des tâches">
        {COLONNES.map((col, i) => {
          const liste = taches.filter((t) => t.colonne === col.c);
          return (
            <div key={col.c} style={{ background: "#e9eef8", borderRadius: 18, padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "2px 4px" }}>
                <h2 style={{ fontSize: 16 }}>{col.l}</h2><span className="note" style={{ fontWeight: 700 }}>{liste.length}</span>
              </div>
              {liste.map((t) => (
                <div key={t.id} style={{ background: "#fff", borderRadius: 12, padding: "12px 14px", border: "1px solid var(--ligne)", boxShadow: col.c === "urgent" ? "inset 4px 0 0 var(--rouge)" : undefined, opacity: col.c === "fait" ? 0.65 : 1 }}>
                  <div style={{ fontWeight: 700, color: "var(--bleu)", lineHeight: 1.35 }}>{t.titre}</div>
                  {t.detail && <div className="note" style={{ marginTop: 4 }}>{t.detail}</div>}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8, fontSize: 13 }}>
                    {t.responsable ? <span style={{ color: "#fff", background: COULEURS[t.responsable] ?? "#4A5672", padding: "2px 8px", borderRadius: 999, fontWeight: 700 }}>{t.responsable}</span> : <span />}
                    <span style={{ color: t.echeance && t.echeance < aujourdhui && col.c !== "fait" ? "var(--rouge)" : "var(--gris)", fontWeight: 600 }}>
                      {t.echeance ? fmtDate(t.echeance) : ""}{t.alerte && " · alerte"}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                    {i > 0 && <BoutonAction secondaire libelle={`← ${COLONNES[i - 1].l}`} action={deplacerTache.bind(null, t.id, COLONNES[i - 1].c)} />}
                    {i < COLONNES.length - 1 && <BoutonAction secondaire libelle={`${COLONNES[i + 1].l} →`} action={deplacerTache.bind(null, t.id, COLONNES[i + 1].c)} />}
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </section>
      <p className="note">Astuce : depuis les <Link href="/alertes">Alertes</Link>, le bouton « En faire une tâche » crée la tâche avec le bon responsable et l’échéance.</p>
    </>
  );
}
