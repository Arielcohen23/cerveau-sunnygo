import Link from "next/link";
import { notFound } from "next/navigation";
import { Formulaire } from "@/components/Formulaire";
import { LienDocument, Televersement } from "@/components/Televersement";
import { Badge, Entete, styleChamp } from "@/components/ui";
import { aujourdhuiParis } from "@/lib/cerveau";
import { requete } from "@/lib/db";
import { fmtDate, fmtEuros } from "@/lib/format";
import { etatPiece, finValidite, piecesRequises, TYPES_PIECES, type Piece } from "@/lib/poseurs";
import { enregistrerDatesPiece, enregistrerFichierPiece, modifierPoseur, ouvrirPiece, preparerDepotPiece } from "../actions";
import { ChampsPoseur, type FichePoseur } from "../ChampsPoseur";

const ETATS = {
  valide: { t: "ok" as const, l: "valide" },
  bientot: { t: "haute" as const, l: "expire bientôt" },
  expiree: { t: "critique" as const, l: "expirée" },
  manquante: { t: "critique" as const, l: "manquante" },
};

export default async function FicheDuPoseur({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [p] = await requete<FichePoseur & { id: string; airtable_id: string | null; latitude: number | null }>(
    "select *, id::text from poseurs where id = $1",
    [id],
  );
  if (!p) notFound();
  const aujourdhui = aujourdhuiParis();
  const [pieces, interventions, contrats] = await Promise.all([
    requete<Piece & { date_document: string | null; date_validite: string | null }>(
      "select type, to_char(date_document,'YYYY-MM-DD') date_document, to_char(date_validite,'YYYY-MM-DD') date_validite, fichier from pieces_poseurs where poseur_id = $1",
      [id],
    ),
    requete<{ id: string; type: string; statut: string; debut: string | null; client: string | null; ville: string | null; montant: string | null }>(
      `select i.id::text, i.type::text, i.statut, to_char(i.date_debut_prevue,'YYYY-MM-DD') debut, d.nom_entreprise client, d.ville, i.facture_montant_ht montant
       from interventions i left join dossiers d on d.airtable_id = i.dossier_airtable_id
       where i.poseur_id = $1 order by i.date_debut_prevue desc nulls last limit 30`,
      [id],
    ),
    requete<{ id: string; numero: string | null; statut: string; lots: string[] }>(
      "select id::text, numero, statut, lots from contrats where poseur_id = $1 order by cree_le desc",
      [id],
    ),
  ]);
  const requises = piecesRequises(p.forme_juridique);
  const types = [...requises, ...Object.keys(TYPES_PIECES).filter((t) => !requises.includes(t))];

  return (
    <>
      <Entete
        surTitre={<><Link href="/poseurs">Poseurs</Link> · {p.airtable_id ? "importé d’Airtable" : "créé dans le Cerveau"}{p.latitude === null && " · position inconnue (renseigner l’adresse)"}</>}
        titre={p.entreprise}
        action={<Link className="bouton secondaire" href={`/contrats?poseur=${id}`}>{contrats.length ? "Voir le contrat" : "Préparer le contrat"}</Link>}
      />

      <section className="carte" aria-labelledby="t-fiche">
        <h2 id="t-fiche" style={{ marginBottom: 14 }}>Fiche</h2>
        <Formulaire action={modifierPoseur.bind(null, id)} bouton="Enregistrer"><ChampsPoseur p={p} /></Formulaire>
      </section>

      <section className="carte defile" aria-labelledby="t-pieces" style={{ padding: "18px 8px 4px" }}>
        <h2 id="t-pieces" style={{ padding: "0 14px" }}>Pièces administratives</h2>
        <p className="note" style={{ padding: "0 14px", margin: "4px 0 8px" }}>
          Une pièce manquante ou expirée bloque les nouveaux bons de commande (article 9.4 du contrat-cadre).
          {p.forme_juridique === "societe" ? " Société : vigilance URSSAF et attestation fiscale non demandées." : ""}
          {!p.forme_juridique && " Forme juridique non renseignée : toutes les pièces sont demandées."}
        </p>
        <table className="tableau" style={{ minWidth: 980 }}>
          <thead><tr><th>Pièce</th><th>État</th><th>Fin de validité</th><th>Dates</th><th>Fichier</th></tr></thead>
          <tbody>
            {types.map((t) => {
              const piece = pieces.find((x) => x.type === t);
              const requise = requises.includes(t);
              const e = etatPiece(piece, aujourdhui);
              const def = TYPES_PIECES[t];
              return (
                <tr key={t} style={requise ? undefined : { opacity: 0.6 }}>
                  <td style={{ fontWeight: 700 }}>{def.libelle}{!requise && <div className="note">non exigée</div>}</td>
                  <td><Badge type={ETATS[e].t}>{ETATS[e].l}</Badge></td>
                  <td>{fmtDate(piece ? finValidite(piece) : null)}</td>
                  <td>
                    <Formulaire action={enregistrerDatesPiece.bind(null, id, t)} bouton="OK" style={{ gap: 8, flexWrap: "nowrap" }}>
                      {def.saisieValidite ? (
                        <input aria-label={`Valable jusqu’au (${def.libelle})`} type="date" name="date_validite" defaultValue={piece?.date_validite ?? ""} style={{ ...styleChamp, height: 34, width: 160 }} />
                      ) : (
                        <input aria-label={`Date du document (${def.libelle})`} type="date" name="date_document" defaultValue={piece?.date_document ?? ""} style={{ ...styleChamp, height: 34, width: 160 }} />
                      )}
                    </Formulaire>
                  </td>
                  <td style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <Televersement libelle={piece?.fichier ? "Remplacer" : "Déposer"} preparer={preparerDepotPiece.bind(null, id, t)} enregistrer={enregistrerFichierPiece.bind(null, id, t)} />
                    {piece?.fichier && <LienDocument ouvrir={ouvrirPiece.bind(null, id, t)} />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="note" style={{ padding: "0 14px" }}>Pour le Kbis, l’URSSAF et l’attestation fiscale, saisissez la date du document : la validité (3 ou 6 mois) est calculée automatiquement.</p>
      </section>

      <section className="carte defile" aria-labelledby="t-interv" style={{ padding: "18px 8px 4px" }}>
        <h2 id="t-interv" style={{ padding: "0 14px" }}>Interventions</h2>
        {interventions.length === 0 ? <p style={{ padding: "0 14px" }}>Aucune intervention. Affectez ce poseur depuis le <Link href="/planning">Planning</Link>.</p> : (
          <table className="tableau" style={{ minWidth: 640 }}>
            <thead><tr><th>Date</th><th>Type</th><th>Client</th><th>Statut</th><th className="nombre">Facturé HT</th></tr></thead>
            <tbody>
              {interventions.map((i) => (
                <tr key={i.id}>
                  <td>{fmtDate(i.debut)}</td><td>{i.type === "vt" ? "Visite technique" : i.type === "pose" ? "Pose" : "SAV"}</td>
                  <td>{i.client ?? "—"} {i.ville && <span className="note">({i.ville})</span>}</td>
                  <td>{i.statut.replace("_", " ")}</td><td className="nombre">{fmtEuros(i.montant ? Number(i.montant) : null)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
