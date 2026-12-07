import Link from "next/link";
import { Badge, Entete, styleChamp } from "@/components/ui";
import { aujourdhuiParis, etatDesStocks } from "@/lib/cerveau";
import { requete } from "@/lib/db";
import { fmtDate, fmtNombre } from "@/lib/format";
import { ajouterJours } from "@/lib/mrp/projection";

const ARTICLE: Record<string, string> = { AERO: "AERO-ELEC", LED: "LED-250W", THERMITUBE: "THERMITUBE-100M", VENTILATEUR: "VENT-18.5" };

export default async function Approvisionnements({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const aujourdhui = aujourdhuiParis();
  const simulees: Record<string, number> = {};
  for (const f of Object.keys(ARTICLE)) {
    const v = Number(sp[`eq_${f}`]);
    if (Number.isFinite(v) && v >= 0 && v <= 50 && sp[`eq_${f}`] !== undefined && sp[`eq_${f}`] !== "") simulees[f] = v;
  }
  const simulation = Object.keys(simulees).length > 0;
  const [etats, reels, destrats] = await Promise.all([
    etatDesStocks(aujourdhui, { equipes: simulees }),
    simulation ? etatDesStocks(aujourdhui) : Promise.resolve(null),
    requete<{ id: string; client: string | null; debut: string; qte: number | null; commande: boolean }>(
      `select i.id::text, d.nom_entreprise client, to_char(i.date_debut_prevue,'YYYY-MM-DD') debut, d.qte_destrat::float qte, i.destrats_commandes commande
       from interventions i join dossiers d on d.airtable_id = i.dossier_airtable_id
       where i.type = 'pose' and i.statut = 'planifiee' and d.famille in ('AERO','DESTRAT') and coalesce(d.qte_destrat,0) > 0
         and i.date_debut_prevue <= $1::date + 30 order by i.date_debut_prevue`,
      [aujourdhui],
    ),
  ]);

  return (
    <>
      <Entete surTitre="Quoi commander, combien, quand et pourquoi · calculé sur le carnet signé et les équipes actives" titre="Approvisionnements" />

      <section className="carte" aria-labelledby="t-sim" style={{ background: "linear-gradient(135deg, var(--bleu-2), var(--bleu))", color: "#fff", border: 0 }}>
        <h2 id="t-sim" style={{ color: "#fff" }}>Simulateur : et si j’avais plus d’équipes ?</h2>
        <p style={{ margin: "6px 0 14px", color: "#dce3f7" }}>Changez le nombre d’équipes par produit : les ruptures, quantités et dates de commande sont recalculées.</p>
        <form style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-end" }}>
          {etats.map((e) => (
            <label key={e.famille} style={{ display: "flex", flexDirection: "column", gap: 6, fontWeight: 600, fontSize: 14, flex: "0 1 170px" }}>
              {e.libelle}
              <input type="number" min={0} max={50} name={`eq_${e.famille}`} defaultValue={simulees[e.famille] ?? e.equipes} style={styleChamp} />
            </label>
          ))}
          <button className="bouton" type="submit">Recalculer</button>
          {simulation && <Link href="/approvisionnements" style={{ color: "#fff" }}>Revenir aux équipes réelles</Link>}
        </form>
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 12 }} aria-label="Recommandations">
        {etats.map((e) => {
          const p = e.projection;
          const reel = reels?.find((r) => r.famille === e.famille)?.projection;
          const retard = p.dateLimiteCommande !== null && p.dateLimiteCommande < aujourdhui;
          const urgence = p.quantiteACommander === 0 ? "ok" : retard || (p.dateLimiteCommande && p.dateLimiteCommande <= ajouterJours(aujourdhui, 14)) ? "critique" : "haute";
          return (
            <article key={e.famille} className="carte" style={{ display: "flex", flexWrap: "wrap", gap: 18, alignItems: "center" }}>
              <div style={{ flex: "none", width: 110, textAlign: "center" }}>
                <div style={{ fontFamily: "var(--titre)", fontWeight: 700, fontSize: 24, color: "var(--bleu)" }}>{fmtNombre(p.quantiteACommander)}</div>
                <div className="note">{e.unite} à commander</div>
              </div>
              <div style={{ flex: "1 1 380px", minWidth: 0 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <strong style={{ fontSize: 17, color: "var(--bleu)" }}>{e.libelle}</strong>
                  <Badge type={urgence}>{p.quantiteACommander === 0 ? "couvert" : retard ? "en retard" : urgence === "critique" ? "urgent" : "à prévoir"}</Badge>
                </div>
                <p style={{ margin: "6px 0 0", lineHeight: 1.55, color: "var(--texte-2)" }}>
                  Carnet : {fmtNombre(e.carnet)} {e.unite} · stock {fmtNombre(e.stockPhysique)} · en transit {fmtNombre(e.enTransit)} · {e.equipes} équipe{e.equipes > 1 ? "s" : ""}.{" "}
                  {p.dateRupture ? `Rupture prévue le ${fmtDate(p.dateRupture)}.` : e.equipes === 0 ? "Aucune équipe : rien n’est consommé dans la projection." : "Pas de rupture sur 6 mois."}{" "}
                  {p.semainesPourFinir && `Carnet posé en ${p.semainesPourFinir} semaines à ce rythme.`}{" "}
                  {e.tailleLot && `Commande par lots de ${e.tailleLot}.`} Délai d’approvisionnement : {e.delaiApproJours} jours.
                </p>
                {reel && (reel.dateRupture !== p.dateRupture || reel.semainesPourFinir !== p.semainesPourFinir) && (
                  <p className="note" style={{ margin: "4px 0 0" }}>Avec les équipes réelles : rupture {reel.dateRupture ? `le ${fmtDate(reel.dateRupture)}` : "aucune"}, carnet en {reel.semainesPourFinir ?? "—"} semaines.</p>
                )}
                <p className="note" style={{ margin: "4px 0 0" }}>Responsable : {e.responsable ?? "—"} · commandé aujourd’hui, arrivée vers le {fmtDate(p.arriveeSiCommandeAujourdhui)}</p>
              </div>
              <div style={{ flex: "none", textAlign: "right", display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end" }}>
                <div className="note">Commander avant le</div>
                <div style={{ fontFamily: "var(--titre)", fontWeight: 700, fontSize: 18, color: retard ? "var(--rouge)" : "var(--bleu)" }}>{p.dateLimiteCommande ? fmtDate(p.dateLimiteCommande) : "—"}</div>
                {p.quantiteACommander > 0 && (
                  <Link className="bouton" style={{ height: 36, fontSize: 13 }} href={`/commandes?nouveau=1&article=${ARTICLE[e.famille]}&qte=${p.quantiteACommander}`}>Préparer la commande</Link>
                )}
              </div>
            </article>
          );
        })}
      </section>

      <section className="carte defile" style={{ padding: "18px 8px 4px" }} aria-labelledby="t-destrat">
        <h2 id="t-destrat" style={{ padding: "0 14px" }}>Destratificateurs à commander (chantier par chantier, J-7)</h2>
        {destrats.length === 0 ? <p style={{ padding: "0 14px" }}>Aucune pose aéro / destrat planifiée dans les 30 prochains jours.</p> : (
          <table className="tableau" style={{ minWidth: 600 }}>
            <thead><tr><th>Chantier</th><th>Pose</th><th className="nombre">Destrats</th><th>Commander avant</th><th>État</th></tr></thead>
            <tbody>
              {destrats.map((d) => (
                <tr key={d.id}>
                  <td><Link href={`/planning?i=${d.id}&semaine=${d.debut}`}>{d.client}</Link></td>
                  <td>{fmtDate(d.debut)}</td><td className="nombre">{fmtNombre(d.qte)}</td><td>{fmtDate(ajouterJours(d.debut, -7))}</td>
                  <td>{d.commande ? <Badge type="ok">commandés</Badge> : ajouterJours(d.debut, -7) < aujourdhui ? <Badge type="critique">en retard</Badge> : <Badge type="haute">à commander</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
