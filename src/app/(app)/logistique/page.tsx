import Link from "next/link";
import { Formulaire } from "@/components/Formulaire";
import { Badge, Entete, Puces, styleChamp, styleEtiquette } from "@/components/ui";
import { aujourdhuiParis } from "@/lib/cerveau";
import { requete } from "@/lib/db";
import { fmtDate, fmtNombre } from "@/lib/format";
import { ajouterJours } from "@/lib/mrp/projection";
import { enregistrerLieu, saisirInventaire } from "./actions";

export default async function Logistique({ searchParams }: { searchParams: Promise<{ vue?: string }> }) {
  const { vue = "arrivages" } = await searchParams;
  const aujourdhui = aujourdhuiParis();
  const [arrivages, preparations, stocks, articles, lieux] = await Promise.all([
    requete<{ id: string; article: string | null; quantite: string; fournisseur: string | null; depot: string | null; transport: string | null; confirmee: boolean; statut: string }>(
      `select c.id::text, (select a.libelle from lignes_commande l join references_articles a on a.id = l.article_id where l.commande_id = c.id limit 1) article,
              (select sum(quantite)::text from lignes_commande l where l.commande_id = c.id) quantite, f.nom fournisseur,
              to_char(coalesce(c.date_livraison_depot, c.date_arrivee_prevue),'YYYY-MM-DD') depot, c.mode_transport transport, coalesce(c.date_confirmee,false) confirmee, c.statut
       from commandes c left join fournisseurs f on f.id = c.fournisseur_id
       where c.statut not in ('recue','annulee') order by depot nulls last`,
    ),
    requete<{ id: string; client: string | null; ville: string | null; debut: string; famille: string | null; nacelle_necessaire: boolean; nacelle_reservee: boolean; materiel_elec_commande: boolean; destrats_commandes: boolean; poseur: string | null }>(
      `select i.id::text, d.nom_entreprise client, d.ville, to_char(i.date_debut_prevue,'YYYY-MM-DD') debut, d.famille,
              coalesce(i.nacelle_necessaire,true) nacelle_necessaire, i.nacelle_reservee, i.materiel_elec_commande, i.destrats_commandes, p.entreprise poseur
       from interventions i left join dossiers d on d.airtable_id = i.dossier_airtable_id left join poseurs p on p.id = i.poseur_id
       where i.type = 'pose' and i.statut = 'planifiee' and i.date_debut_prevue <= $1::date + 30 order by i.date_debut_prevue`,
      [aujourdhui],
    ),
    requete<{ lieu: string | null; article: string; quantite: string; dernier: string | null }>(
      `select l.nom lieu, a.libelle article, sum(m.quantite)::text quantite, to_char(max(m.date) filter (where m.type = 'inventaire'),'YYYY-MM-DD') dernier
       from mouvements_stock m join references_articles a on a.id = m.article_id left join lieux_stockage l on l.id = m.lieu_id
       group by l.nom, a.libelle having sum(m.quantite) <> 0 order by l.nom, a.libelle`,
    ),
    requete<{ id: string; libelle: string }>("select id::text, libelle from references_articles where actif order by libelle"),
    requete<{ id: string; nom: string; adresse: string | null; type: string }>("select id::text, nom, adresse, type from lieux_stockage order by nom"),
  ]);

  return (
    <>
      <Entete surTitre="Arrivages au dépôt, préparation des chantiers (nacelles, matériel) et stocks par lieu" titre="Transport et logistique" />
      <Puces actif={vue} lien={(v) => `?vue=${v}`} options={[{ valeur: "arrivages", libelle: "Arrivages" }, { valeur: "chantiers", libelle: "Préparation des chantiers" }, { valeur: "stocks", libelle: "Stocks et inventaire" }]} />

      {vue === "arrivages" && (
        <section className="carte defile" style={{ padding: "8px 8px 4px" }} aria-label="Arrivages">
          {arrivages.length === 0 ? <p style={{ padding: 14 }}>Aucun arrivage attendu.</p> : (
            <table className="tableau" style={{ minWidth: 760 }}>
              <thead><tr><th>Dépôt prévu</th><th>Marchandise</th><th>Fournisseur</th><th>Transport</th><th>État</th></tr></thead>
              <tbody>
                {arrivages.map((a) => (
                  <tr key={a.id}>
                    <td style={{ fontWeight: 700 }}>{fmtDate(a.depot)}{!a.confirmee && <div className="note">estimée</div>}</td>
                    <td><Link href={`/commandes?c=${a.id}`}>{fmtNombre(Number(a.quantite))} × {a.article}</Link></td>
                    <td>{a.fournisseur ?? "—"}</td><td>{a.transport ?? "—"}</td>
                    <td>{a.depot && a.depot < aujourdhui ? <Badge type="critique">en retard</Badge> : <Badge type="moyenne">{a.statut.replace("_", " ")}</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {vue === "chantiers" && (
        <section className="carte defile" style={{ padding: "8px 8px 4px" }} aria-label="Préparation des chantiers">
          <p className="note" style={{ padding: "6px 14px" }}>Poses des 30 prochains jours. Nacelle, destrats et matériel électrique se commandent au plus tard 7 jours avant (≈ 500 € de nacelle par chantier aéro).</p>
          {preparations.length === 0 ? <p style={{ padding: 14 }}>Aucune pose planifiée dans les 30 jours.</p> : (
            <table className="tableau" style={{ minWidth: 900 }}>
              <thead><tr><th>Pose</th><th>Chantier</th><th>Poseur</th><th>Avant le</th><th>Nacelle</th><th>Destrats</th><th>Matériel élec.</th></tr></thead>
              <tbody>
                {preparations.map((p) => {
                  const limite = ajouterJours(p.debut, -7);
                  const etat = (requis: boolean, fait: boolean) => !requis ? <span className="note">—</span> : fait ? <Badge type="ok">fait</Badge> : limite < aujourdhui ? <Badge type="critique">en retard</Badge> : <Badge type="haute">à faire</Badge>;
                  return (
                    <tr key={p.id}>
                      <td style={{ fontWeight: 700 }}>{fmtDate(p.debut)}</td>
                      <td><Link href={`/planning?i=${p.id}&semaine=${p.debut}`}>{p.client}</Link> <span className="note">{p.ville}</span></td>
                      <td>{p.poseur ?? "—"}</td><td>{fmtDate(limite)}</td>
                      <td>{etat(p.nacelle_necessaire, p.nacelle_reservee)}</td>
                      <td>{etat(["AERO", "DESTRAT"].includes(p.famille ?? ""), p.destrats_commandes)}</td>
                      <td>{etat(p.famille === "AERO", p.materiel_elec_commande)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      )}

      {vue === "stocks" && (
        <>
          <section className="carte defile" style={{ padding: "8px 8px 4px" }} aria-label="Stock par lieu">
            <table className="tableau" style={{ minWidth: 600 }}>
              <thead><tr><th>Lieu</th><th>Article</th><th className="nombre">Quantité</th><th>Dernier inventaire</th></tr></thead>
              <tbody>
                {stocks.map((s, i) => (
                  <tr key={i}><td>{s.lieu ?? "Non affecté"}</td><td>{s.article}</td><td className="nombre">{fmtNombre(Number(s.quantite))}</td><td>{s.dernier ? fmtDate(s.dernier) : <Badge type="haute">jamais</Badge>}</td></tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="carte" aria-labelledby="t-inv">
            <h2 id="t-inv" style={{ marginBottom: 6 }}>Saisir un inventaire</h2>
            <p className="note" style={{ margin: "0 0 14px" }}>Indiquez la quantité réellement comptée : l’écart est enregistré et les projections sont recalculées.</p>
            <Formulaire action={saisirInventaire} bouton="Enregistrer l’inventaire">
              <label style={styleEtiquette}>Article<select name="article_id" style={styleChamp}>{articles.map((a) => <option key={a.id} value={a.id}>{a.libelle}</option>)}</select></label>
              <label style={styleEtiquette}>Lieu<select name="lieu_id" style={styleChamp}>{lieux.map((l) => <option key={l.id} value={l.id}>{l.nom}</option>)}</select></label>
              <label style={{ ...styleEtiquette, flex: "0 1 160px" }}>Quantité comptée<input name="quantite" type="number" min={0} style={styleChamp} required /></label>
            </Formulaire>
          </section>
          <section className="carte" aria-labelledby="t-lieux">
            <h2 id="t-lieux" style={{ marginBottom: 12 }}>Lieux de stockage</h2>
            {lieux.map((l) => (
              <Formulaire key={l.id} action={enregistrerLieu.bind(null, l.id)} bouton="Enregistrer" style={{ marginBottom: 10 }}>
                <label style={styleEtiquette}>Nom<input name="nom" style={styleChamp} defaultValue={l.nom} /></label>
                <label style={{ ...styleEtiquette, flex: "2 1 300px" }}>Adresse<input name="adresse" style={styleChamp} defaultValue={l.adresse ?? ""} placeholder="à renseigner" /></label>
              </Formulaire>
            ))}
            <Formulaire action={enregistrerLieu.bind(null, null)} bouton="Ajouter le lieu">
              <label style={styleEtiquette}>Nouveau lieu<input name="nom" style={styleChamp} /></label>
              <label style={{ ...styleEtiquette, flex: "2 1 300px" }}>Adresse<input name="adresse" style={styleChamp} /></label>
            </Formulaire>
          </section>
        </>
      )}
    </>
  );
}
