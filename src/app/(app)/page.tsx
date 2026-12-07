import Link from "next/link";
import { aujourdhuiParis, etatDesStocks } from "@/lib/cerveau";
import { analysesDuJour } from "@/lib/analyses";
import { requete } from "@/lib/db";
import { fmtDate, fmtDateLongue, fmtEurosCourt, fmtNombre } from "@/lib/format";
import { utilisateurCourant } from "@/lib/supabase/server";

export default async function TableauDeBord() {
  const aujourdhui = aujourdhuiParis();
  const [moi, stocks, alertes, [totaux], [poseurs], [qualite], analyses] = await Promise.all([
    utilisateurCourant(),
    etatDesStocks(aujourdhui),
    requete<{ id: string; criticite: string; probleme: string; solution: string | null; responsable: string | null; date_limite: string | null }>(
      `select id, criticite, probleme, solution, responsable, to_char(date_limite,'YYYY-MM-DD') date_limite from alertes
       where statut = 'ouverte'
       order by case criticite when 'critique' then 0 when 'haute' then 1 when 'moyenne' then 2 else 3 end, date_limite nulls last
       limit 5`,
    ),
    requete<{ dossiers: number; prime: string; critiques: number }>(
      `select (select count(*)::int from dossiers where actif) dossiers,
              (select coalesce(sum(montant_prime_ht),0) from dossiers where actif) prime,
              (select count(*)::int from alertes where statut = 'ouverte' and criticite = 'critique') critiques`,
    ),
    requete<{ actifs: number; recrutement: number }>(
      `select count(*) filter (where statut = 'actif')::int actifs, count(*) filter (where statut = 'recrutement')::int recrutement from poseurs`,
    ),
    requete<{ sans_coord: number; sans_date: number }>(
      `select count(*) filter (where latitude is null)::int sans_coord,
              count(*) filter (where date_installation is null)::int sans_date
       from dossiers where actif`,
    ),
    analysesDuJour(),
  ]);

  const aero = stocks.find((s) => s.famille === "AERO");
  const led = stocks.find((s) => s.famille === "LED");

  return (
    <>
      <header className="entete">
        <div className="sur-titre" style={{ textTransform: "capitalize" }}>{fmtDateLongue(aujourdhui)}</div>
        <h1>Bonjour {moi?.nom.split(" ")[0]}</h1>
      </header>

      <section className="grille-kpi" aria-label="Indicateurs clés">
        <div className="carte kpi">
          <div className="libelle">Dossiers signés à poser</div>
          <div className="valeur">{fmtNombre(totaux.dossiers)}</div>
          <div className="detail">{fmtNombre(qualite.sans_date)} sans date d’installation</div>
        </div>
        <div className="carte kpi">
          <div className="libelle">Primes CEE HT du carnet</div>
          <div className="valeur">{fmtEurosCourt(Number(totaux.prime))}</div>
          <div className="detail">à encaisser après pose</div>
        </div>
        {aero && (
          <div className="carte kpi">
            <div className="libelle">Aérothermes à poser</div>
            <div className="valeur">{fmtNombre(aero.carnet)}</div>
            <div className="detail">{fmtNombre(aero.stockPhysique)} en stock · {fmtNombre(aero.enTransit)} en transit</div>
          </div>
        )}
        {led && (
          <div className="carte kpi">
            <div className="libelle">LED à poser</div>
            <div className="valeur">{fmtNombre(led.carnet)}</div>
            <div className="detail">{fmtNombre(led.stockPhysique)} en stock · {fmtNombre(led.enTransit)} en transit</div>
          </div>
        )}
        <div className="carte kpi">
          <div className="libelle">Alertes critiques</div>
          <div className="valeur" style={{ color: totaux.critiques ? "var(--rouge)" : undefined }}>{totaux.critiques}</div>
          <div className="detail"><Link href="/alertes">Voir toutes les alertes</Link></div>
        </div>
        <div className="carte kpi">
          <div className="libelle">Poseurs actifs</div>
          <div className="valeur">{poseurs.actifs}</div>
          <div className="detail">{poseurs.recrutement} en recrutement</div>
        </div>
      </section>

      <div className="ligne-flex">
        <section className="carte" aria-labelledby="t-reco" style={{ flexGrow: 3 }}>
          <h2 id="t-reco">Le Cerveau recommande</h2>
          <p className="note" style={{ margin: "4px 0 6px" }}>Les 5 actions les plus urgentes. Rien n’est commandé ni payé sans votre validation.</p>
          {alertes.length === 0 && <p>Aucune alerte ouverte.</p>}
          {alertes.map((a) => (
            <div className="alerte" key={a.id}>
              <span className={`badge ${a.criticite}`} style={{ alignSelf: "flex-start" }}>{a.criticite}</span>
              <div className="corps">
                <div className="titre">{a.probleme}</div>
                {a.solution && <div className="texte">{a.solution}</div>}
              </div>
              <div className="note" style={{ textAlign: "right" }}>
                {a.responsable}
                {a.date_limite && <><br />{a.date_limite < aujourdhui ? "en retard depuis le" : "avant le"} {fmtDate(a.date_limite)}</>}
              </div>
            </div>
          ))}
        </section>

        <section className="carte" aria-labelledby="t-donnees" style={{ flexGrow: 2 }}>
          <h2 id="t-donnees">Le Cerveau a remarqué</h2>
          <p className="note" style={{ margin: "4px 0 6px" }}>Analyses recalculées à chaque affichage.</p>
          {analyses.slice(0, 6).map((a, i) => (
            <div key={i} style={{ padding: "10px 0", borderTop: i ? "1px solid var(--ligne-2)" : undefined }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: ".05em", textTransform: "uppercase", color: "var(--bleu-2)" }}>{a.type}</div>
              <div style={{ fontWeight: 700, color: "var(--bleu)", marginTop: 2 }}>{a.lien ? <Link href={a.lien} style={{ textDecoration: "none" }}>{a.titre}</Link> : a.titre}</div>
              <div className="note" style={{ marginTop: 2, lineHeight: 1.45 }}>{a.detail}</div>
            </div>
          ))}
          {analyses.length > 6 && <p style={{ marginBottom: 0 }}><Link href="/cerveau">Voir les {analyses.length} analyses</Link></p>}
        </section>
      </div>

      <section className="carte" aria-labelledby="t-carnet">
        <h2 id="t-carnet">Carnet et stocks par produit</h2>
        <div className="defile">
          <table className="tableau" style={{ minWidth: 760, marginTop: 8 }}>
            <thead>
              <tr>
                <th>Produit</th>
                <th className="nombre">Dossiers</th>
                <th className="nombre">À poser</th>
                <th className="nombre">Stock + transit</th>
                <th className="nombre">Équipes</th>
                <th>Rupture prévue</th>
                <th className="nombre">Primes HT</th>
              </tr>
            </thead>
            <tbody>
              {stocks.map((s) => (
                <tr key={s.famille}>
                  <td><Link href={`/stocks#${s.famille}`} style={{ fontWeight: 700, textDecoration: "none" }}>{s.libelle}</Link></td>
                  <td className="nombre">{s.dossiers}</td>
                  <td className="nombre">{fmtNombre(s.carnet)} {s.unite === "rouleaux" ? "rlx" : ""}</td>
                  <td className="nombre">{fmtNombre(s.stockPhysique + s.enTransit)}</td>
                  <td className="nombre">{s.equipes}</td>
                  <td>
                    {s.projection.dateRupture ? <span className="badge critique">{fmtDate(s.projection.dateRupture)}</span>
                      : s.equipes === 0 && s.carnet > 0 ? <span className="badge haute">aucune équipe</span>
                      : <span className="badge ok">aucune</span>}
                  </td>
                  <td className="nombre">{fmtEurosCourt(s.primeHt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
