import Link from "next/link";
import { notFound } from "next/navigation";
import { Formulaire } from "@/components/Formulaire";
import { Badge, Entete, styleChamp, styleEtiquette } from "@/components/ui";
import { CHAMPS_ECRITURE, CHAMPS_ECRITURE_EN_ATTENTE, STATUTS_FINALISATION, type ChampEcriture } from "@/lib/airtable/champs";
import { requete } from "@/lib/db";
import { fmtDate, fmtEuros, fmtNombre } from "@/lib/format";
import { utilisateurCourant } from "@/lib/supabase/server";
import { majFiche } from "./actions";

const FAMILLES: Record<string, string> = { AERO: "Aéro + destrat", DESTRAT: "Destrat", LED: "LED", VENTILATEUR: "Ventilateurs", VMC: "VMC serre", THERMITUBE: "Thermitube" };

type Fiche = Record<string, string | null> & {
  airtable_id: string; nom_entreprise: string | null; famille: string | null; type_produit: string | null; type_entreprise: string | null;
  statut_admin: string | null; statut_facturation: string | null; date_signature: string | null; montant_prime_ht: string | null;
  qte_led: string | null; qte_produit_1: string | null; reference_produit: string | null; synchro_le: string | null; actif: string | null;
};

const SUIVI = ["statutFinalisation", "dateVt", "dateInstallation"];
const TERRAIN = ["adresseTravaux", "codePostal", "ville", "secteurPoseurs", "latitude", "longitude", "nbAeroForce", "nbDestratForce", "nbLedReel", "surface"];

export default async function FicheChantier({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^rec[A-Za-z0-9]{14}$/.test(id)) notFound();
  const autorises = CHAMPS_ECRITURE as Record<string, ChampEcriture>;
  const enAttente = CHAMPS_ECRITURE_EN_ATTENTE as Record<string, ChampEcriture>;
  const tous = { ...enAttente, ...autorises };

  const [moi, [d], interventions, historique] = await Promise.all([
    utilisateurCourant(),
    requete<Fiche>(
      `select airtable_id, nom_entreprise, famille, type_produit, type_entreprise, statut_admin, statut_facturation, reference_produit,
              to_char(date_signature,'YYYY-MM-DD') date_signature, montant_prime_ht::text, qte_led::text, qte_produit_1::text, actif::text,
              to_char(synchro_le at time zone 'Europe/Paris','DD/MM à HH24:MI') synchro_le,
              ${Object.entries(tous)
                .map(([k, f]) => (f.type === "date" ? `to_char(${f.colonne} at time zone 'Europe/Paris','YYYY-MM-DD')` : `${f.colonne}::text`) + ` as "${k}"`)
                .join(", ")}
       from dossiers where airtable_id = $1`,
      [id],
    ),
    requete<{ type: string; statut: string; debut: string | null; fin: string | null; poseur: string | null }>(
      `select i.type::text, i.statut, to_char(i.date_debut_prevue,'YYYY-MM-DD') debut, to_char(i.date_fin_prevue,'YYYY-MM-DD') fin, p.entreprise poseur
       from interventions i left join poseurs p on p.id = i.poseur_id where i.dossier_airtable_id = $1 order by i.date_debut_prevue nulls last`,
      [id],
    ),
    requete<{ quand: string; qui: string | null; action: string; apres: Record<string, unknown> | null }>(
      `select to_char(j.quand at time zone 'Europe/Paris','DD/MM/YYYY HH24:MI') quand, u.nom qui, j.action, j.apres
       from journal j left join utilisateurs u on u.id = j.qui where j.objet_type = 'dossier' and j.objet_id = $1 order by j.id desc limit 20`,
      [id],
    ),
  ]);
  if (!d) notFound();
  const peutModifier = moi?.role === "direction" || moi?.role === "technique" || moi?.role === "admin";

  const champ = (k: string) => {
    const f = tous[k];
    const actif = peutModifier && k in autorises;
    const v = d[k] ?? "";
    const commun = { name: actif ? k : undefined, defaultValue: v, disabled: !actif, style: { ...styleChamp, ...(actif ? {} : { background: "var(--ligne-2)", color: "var(--gris)" }) } };
    return (
      <label key={k} style={{ ...styleEtiquette, flex: k === "adresseTravaux" ? "2 1 320px" : "1 1 180px" }}>
        {f.libelle}
        {f.type === "choix" ? (
          <select {...commun}>
            <option value="">—</option>
            {STATUTS_FINALISATION.map((s) => <option key={s} value={s}>{s.trim()}</option>)}
            {v && !STATUTS_FINALISATION.includes(v) && <option value={v}>{v}</option>}
          </select>
        ) : f.type === "date" ? (
          <input type="date" {...commun} />
        ) : (
          <input inputMode={f.type === "nombre" ? "decimal" : undefined} {...commun} />
        )}
      </label>
    );
  };
  const terrainVerrouille = TERRAIN.some((k) => !(k in autorises));

  return (
    <>
      <Entete
        surTitre={<><Link href="/chantiers">Chantiers</Link> · {FAMILLES[d.famille ?? ""] ?? d.type_produit ?? "—"} · signé le {fmtDate(d.date_signature)}</>}
        titre={d.nom_entreprise ?? "Dossier sans nom"}
        action={<a className="bouton secondaire" href={`https://airtable.com/app2vNV8vhaVXaxm9/tblBr8VupS64PsUxg/${d.airtable_id}`} target="_blank" rel="noreferrer">Ouvrir dans Airtable</a>}
      />

      <section className="carte" aria-label="Résumé" style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
        <div><div className="note">Prime HT</div><strong>{fmtEuros(d.montant_prime_ht ? Number(d.montant_prime_ht) : null)}</strong></div>
        <div><div className="note">Quantités</div><strong>
          {d.famille === "AERO" ? `${fmtNombre(Number(d.nbAeroForce ?? 0))} aéros · ${fmtNombre(Number(d.nbDestratForce ?? 0))} destrats`
            : d.famille === "DESTRAT" ? `${fmtNombre(Number(d.nbDestratForce ?? 0))} destrats`
            : d.famille === "LED" ? `${fmtNombre(Number(d.qte_led ?? 0))} LED (devis)`
            : d.famille === "VENTILATEUR" ? `${fmtNombre(Number(d.qte_produit_1 ?? 0))} ventilateurs`
            : d.surface ? `${fmtNombre(Number(d.surface))} m²` : "—"}
        </strong></div>
        <div><div className="note">Statut admin</div><strong>{d.statut_admin ?? "—"}</strong></div>
        <div><div className="note">Facturation</div><strong>{d.statut_facturation ?? "—"}</strong></div>
        <div><div className="note">Type d’entreprise</div><strong>{d.type_entreprise ?? "—"}</strong></div>
        <div><div className="note">Copie Airtable du</div><strong>{d.synchro_le ?? "—"}</strong></div>
        {d.actif === "false" && <Badge type="info">hors carnet à poser</Badge>}
      </section>

      <section className="carte" aria-labelledby="t-suivi">
        <h2 id="t-suivi" style={{ marginTop: 0 }}>Suivi du chantier</h2>
        {peutModifier ? (
          <Formulaire action={majFiche.bind(null, d.airtable_id)} bouton="Enregistrer dans Airtable">{SUIVI.map(champ)}</Formulaire>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>{SUIVI.map(champ)}</div>
        )}
        <p className="note" style={{ marginBottom: 0 }}>Seuls les champs modifiés sont envoyés à Airtable, et chaque modification est inscrite au journal (avant / après).</p>
      </section>

      <section className="carte" aria-labelledby="t-terrain">
        <h2 id="t-terrain" style={{ marginTop: 0 }}>Adresse et quantités</h2>
        {terrainVerrouille && (
          <p className="note" style={{ marginTop: 0 }}>
            Ces champs sont en lecture seule en attendant l’accord d’Andy pour que le Cerveau puisse les écrire dans Airtable. Une quantité saisie ici remplace le calcul automatique d’Airtable (champs « forcé (ST) ») ; vide = retour au calcul automatique. Ces champs n’entrent pas dans les formules de prime.
          </p>
        )}
        {peutModifier && !terrainVerrouille ? (
          <Formulaire action={majFiche.bind(null, d.airtable_id)} bouton="Enregistrer dans Airtable">{TERRAIN.map(champ)}</Formulaire>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>{TERRAIN.map(champ)}</div>
        )}
      </section>

      <section className="carte" aria-labelledby="t-interv">
        <h2 id="t-interv" style={{ marginTop: 0 }}>Interventions</h2>
        {interventions.length === 0 ? (
          <p className="note">Aucune intervention. <Link href={`/planning?planifier=${d.airtable_id}`}>Planifier</Link></p>
        ) : (
          <table className="tableau"><thead><tr><th>Type</th><th>Poseur</th><th>Du</th><th>Au</th><th>Statut</th></tr></thead>
            <tbody>{interventions.map((i, n) => <tr key={n}><td>{i.type}</td><td>{i.poseur ?? "—"}</td><td>{fmtDate(i.debut)}</td><td>{fmtDate(i.fin)}</td><td>{i.statut.replace(/_/g, " ")}</td></tr>)}</tbody>
          </table>
        )}
      </section>

      <section className="carte" aria-labelledby="t-histo">
        <h2 id="t-histo" style={{ marginTop: 0 }}>Historique des modifications</h2>
        {historique.length === 0 ? <p className="note">Aucune modification faite depuis le Cerveau.</p> : (
          <table className="tableau"><thead><tr><th>Quand</th><th>Qui</th><th>Action</th><th>Nouvelles valeurs</th></tr></thead>
            <tbody>{historique.map((h, n) => (
              <tr key={n}><td style={{ whiteSpace: "nowrap" }}>{h.quand}</td><td>{h.qui ?? "Cerveau"}</td><td>{h.action.replace(/^airtable:/, "").replace(/_/g, " ")}</td>
                <td className="note">{Object.entries(h.apres ?? {}).filter(([k]) => k !== "resultat").map(([k, v]) => `${tous[k]?.libelle ?? k} : ${v ?? "vide"}`).join(" · ")}</td></tr>
            ))}</tbody>
          </table>
        )}
      </section>
    </>
  );
}
