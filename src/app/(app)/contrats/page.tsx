import Link from "next/link";
import { BoutonAction, Formulaire } from "@/components/Formulaire";
import { LienDocument, Televersement } from "@/components/Televersement";
import { Badge, Entete, Kpi, Puces, styleChamp, styleEtiquette } from "@/components/ui";
import { aujourdhuiParis } from "@/lib/cerveau";
import { requete } from "@/lib/db";
import { fmtDate, fmtEuros } from "@/lib/format";
import { dossierComplet, type Piece } from "@/lib/poseurs";
import { changerStatutBon, changerStatutContrat, creerContrat, enregistrerContratSigne, ouvrirContrat, preparerDepotContrat } from "./actions";

const STATUTS: Record<string, { l: string; t: "ok" | "haute" | "moyenne" | "critique" | "info" }> = {
  brouillon: { l: "À envoyer", t: "moyenne" },
  en_signature: { l: "En signature", t: "haute" },
  signe: { l: "Signé", t: "ok" },
  suspendu: { l: "Suspendu", t: "critique" },
  resilie: { l: "Résilié", t: "info" },
};
const LOTS: Record<string, string> = { A: "A · Aérothermes", B: "B · Destrats", C: "C · LED agricole", D: "D · LED tertiaire" };

export default async function Contrats({ searchParams }: { searchParams: Promise<{ vue?: string; poseur?: string }> }) {
  const { vue, poseur } = await searchParams;
  const aujourdhui = aujourdhuiParis();
  const [contrats, poseurs, bons] = await Promise.all([
    requete<{ id: string; numero: string; statut: string; lots: string[]; entreprise: string; poseur_id: string; forme: string | null; pieces: Piece[] | null; envoi: string | null; signature: string | null; echeance: string | null; fichier: string | null }>(
      `select c.id::text, c.numero, c.statut, c.lots, p.entreprise, p.id::text poseur_id, p.forme_juridique forme,
              (select json_agg(json_build_object('type', x.type, 'date_document', x.date_document, 'date_validite', x.date_validite, 'fichier', x.fichier)) from pieces_poseurs x where x.poseur_id = p.id) pieces,
              to_char(c.date_envoi,'YYYY-MM-DD') envoi, to_char(c.date_signature,'YYYY-MM-DD') signature, to_char(c.date_echeance,'YYYY-MM-DD') echeance, c.fichier
       from contrats c join poseurs p on p.id = c.poseur_id
       order by case c.statut when 'en_signature' then 0 when 'brouillon' then 1 when 'suspendu' then 2 when 'signe' then 3 else 4 end, c.cree_le desc`,
    ),
    requete<{ id: string; entreprise: string; familles: string[] | null }>(
      `select p.id::text, p.entreprise, p.familles from poseurs p
       where p.statut <> 'indisponible' and not exists (select 1 from contrats c where c.poseur_id = p.id and c.statut in ('brouillon','en_signature','signe'))
       order by p.entreprise`,
    ),
    requete<{ id: string; numero: string; statut: string; montant_ht: string; entreprise: string; client: string | null; emission: string | null; limite: string | null; intervention_id: string | null }>(
      `select b.id::text, b.numero, b.statut, b.montant_ht, p.entreprise, d.nom_entreprise client, to_char(b.date_emission,'YYYY-MM-DD') emission,
              to_char(b.date_limite_reponse at time zone 'Europe/Paris','DD/MM HH24:MI') limite, b.intervention_id::text
       from bons_commande b join poseurs p on p.id = b.poseur_id left join dossiers d on d.airtable_id = b.dossier_airtable_id
       order by b.cree_le desc limit 100`,
    ),
  ]);
  const vueBons = vue === "bons";
  const preselection = poseur && poseurs.some((p) => p.id === poseur) ? poseur : undefined;

  return (
    <>
      <Entete surTitre="Contrat-cadre SunnyGo PRO · loi n° 75-1334 · bons de commande par chantier" titre="Contrats de sous-traitance" />

      <section className="grille-kpi">
        <Kpi libelle="Contrats signés" valeur={contrats.filter((c) => c.statut === "signe").length} />
        <Kpi libelle="En signature" valeur={contrats.filter((c) => c.statut === "en_signature").length} couleur="var(--ambre)" />
        <Kpi libelle="Poseurs sans contrat" valeur={poseurs.length} />
        <Kpi libelle="Bons de commande en attente" valeur={bons.filter((b) => b.statut === "envoye").length} detail="réponse sous 48 h" />
      </section>

      <Puces actif={vueBons ? "bons" : null} lien={(v) => (v ? "?vue=bons" : "/contrats")} options={[{ valeur: null, libelle: "Contrats-cadres" }, { valeur: "bons", libelle: "Bons de commande" }]} />

      {!vueBons && (
        <>
          <section className="carte" aria-labelledby="t-nouveau">
            <h2 id="t-nouveau">Préparer un contrat</h2>
            <p className="note" style={{ margin: "4px 0 14px" }}>Le numéro SG-ST est attribué automatiquement. Seuls les lots A à D existent dans le modèle actuel.</p>
            <Formulaire action={creerContrat} bouton="Créer le contrat">
              <label style={styleEtiquette}>
                Poseur
                <select name="poseur_id" style={styleChamp} defaultValue={preselection ?? ""} required>
                  <option value="" disabled>Choisir…</option>
                  {poseurs.map((p) => <option key={p.id} value={p.id}>{p.entreprise}</option>)}
                </select>
              </label>
              <fieldset style={{ border: 0, padding: 0, margin: 0, flex: "2 1 320px" }}>
                <legend style={{ fontWeight: 600, fontSize: 14, marginBottom: 6 }}>Lots confiés</legend>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
                  {Object.entries(LOTS).map(([c, l]) => <label key={c} style={{ display: "inline-flex", gap: 6 }}><input type="checkbox" name={`lot_${c}`} /> {l}</label>)}
                </div>
              </fieldset>
              <label style={styleEtiquette}>
                Garantie de paiement (art. 8)
                <select name="garantie" style={styleChamp} defaultValue="delegation">
                  <option value="delegation">Délégation de paiement</option>
                  <option value="caution">Caution bancaire</option>
                </select>
              </label>
            </Formulaire>
          </section>

          <section className="carte defile" style={{ padding: "8px 8px 4px" }} aria-label="Contrats">
            {contrats.length === 0 ? <p style={{ padding: 14 }}>Aucun contrat pour l’instant.</p> : (
              <table className="tableau" style={{ minWidth: 980 }}>
                <thead><tr><th>N°</th><th>Sous-traitant</th><th>Lots</th><th>Statut</th><th>Pièces</th><th>Dates</th><th>Actions</th></tr></thead>
                <tbody>
                  {contrats.map((c) => {
                    const d = dossierComplet(c.forme, c.pieces ?? [], aujourdhui);
                    return (
                      <tr key={c.id}>
                        <td style={{ fontWeight: 700 }}>{c.numero}</td>
                        <td><Link href={`/poseurs/${c.poseur_id}`}>{c.entreprise}</Link></td>
                        <td>{c.lots.join(" · ")}</td>
                        <td><Badge type={STATUTS[c.statut]?.t ?? "info"}>{STATUTS[c.statut]?.l ?? c.statut}</Badge></td>
                        <td>{d.complet ? <Badge type="ok">complètes</Badge> : <Link href={`/poseurs/${c.poseur_id}`}><Badge type="haute">{d.manquantes.length} à fournir</Badge></Link>}</td>
                        <td className="note">
                          {c.envoi && <>envoyé le {fmtDate(c.envoi)}<br /></>}
                          {c.signature && <>signé le {fmtDate(c.signature)}<br /></>}
                          {c.echeance && <>renouvellement le {fmtDate(c.echeance)}</>}
                        </td>
                        <td style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <Link className="bouton secondaire" style={{ height: 32, fontSize: 12, padding: "0 10px" }} href={`/impression/contrat/${c.id}`} target="_blank">Fiche à imprimer</Link>
                          {c.statut === "brouillon" && <BoutonAction libelle="Envoyé en signature" action={changerStatutContrat.bind(null, c.id, "en_signature")} />}
                          {c.statut === "en_signature" && <BoutonAction libelle="Marquer signé" action={changerStatutContrat.bind(null, c.id, "signe")} />}
                          {c.statut === "signe" && <BoutonAction secondaire libelle="Suspendre" confirmation="Suspendre ce contrat ?" action={changerStatutContrat.bind(null, c.id, "suspendu")} />}
                          {c.statut === "suspendu" && <BoutonAction libelle="Réactiver" action={changerStatutContrat.bind(null, c.id, "signe")} />}
                          <Televersement libelle={c.fichier ? "Remplacer le PDF signé" : "Déposer le PDF signé"} accept="application/pdf" preparer={preparerDepotContrat.bind(null, c.id)} enregistrer={enregistrerContratSigne.bind(null, c.id)} />
                          {c.fichier && <LienDocument ouvrir={ouvrirContrat.bind(null, c.id)} libelle="Voir le PDF" />}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}

      {vueBons && (
        <section className="carte defile" style={{ padding: "8px 8px 4px" }} aria-label="Bons de commande">
          <p className="note" style={{ padding: "6px 14px" }}>Les bons de commande se créent depuis le Planning, au moment d’affecter un poseur : prix = grille × quantités du dossier.</p>
          {bons.length === 0 ? <p style={{ padding: 14 }}>Aucun bon de commande.</p> : (
            <table className="tableau" style={{ minWidth: 900 }}>
              <thead><tr><th>N°</th><th>Chantier</th><th>Poseur</th><th className="nombre">Montant HT</th><th>Statut</th><th>Actions</th></tr></thead>
              <tbody>
                {bons.map((b) => (
                  <tr key={b.id}>
                    <td style={{ fontWeight: 700 }}>{b.numero}</td>
                    <td>{b.client ?? "—"}</td>
                    <td>{b.entreprise}</td>
                    <td className="nombre">{fmtEuros(Number(b.montant_ht))}</td>
                    <td>
                      <Badge type={b.statut === "accepte" ? "ok" : b.statut === "refuse" ? "critique" : b.statut === "envoye" ? "haute" : "moyenne"}>{b.statut === "envoye" ? `attente (${b.limite})` : b.statut}</Badge>
                    </td>
                    <td style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <Link className="bouton secondaire" style={{ height: 32, fontSize: 12, padding: "0 10px" }} href={`/impression/bon/${b.id}`} target="_blank">Imprimer</Link>
                      {b.statut === "brouillon" && <BoutonAction libelle="Envoyé au poseur" action={changerStatutBon.bind(null, b.id, "envoye")} />}
                      {b.statut === "envoye" && <><BoutonAction libelle="Accepté" action={changerStatutBon.bind(null, b.id, "accepte")} /><BoutonAction secondaire libelle="Refusé" action={changerStatutBon.bind(null, b.id, "refuse")} /></>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </>
  );
}
