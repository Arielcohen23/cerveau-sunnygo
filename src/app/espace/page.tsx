import { redirect } from "next/navigation";
import { BoutonAction, Formulaire } from "@/components/Formulaire";
import { Televersement } from "@/components/Televersement";
import { Badge, styleChamp, styleEtiquette } from "@/components/ui";
import { requete } from "@/lib/db";
import { fmtDate, fmtNombre } from "@/lib/format";
import { utilisateurCourant } from "@/lib/supabase/server";
import { cocherCertificall, demarrer, enregistrerDocumentFin, enregistrerFacture, enregistrerFichierFacture, preparerDepot, terminer } from "./actions";

export const dynamic = "force-dynamic";

const STATUTS: Record<string, { l: string; t: "ok" | "haute" | "moyenne" | "info" }> = {
  planifiee: { l: "À venir", t: "moyenne" },
  demarree: { l: "En cours", t: "haute" },
  terminee: { l: "Terminé, documents attendus", t: "haute" },
  validee: { l: "Validé", t: "ok" },
};

/** Espace poseur : ses chantiers, démarrage, fin, documents, photos Certificall et facture. */
export default async function EspacePoseur() {
  const moi = await utilisateurCourant();
  if (!moi) redirect("/connexion");
  if (moi.role !== "poseur" || !moi.poseur_id) redirect("/");

  const chantiers = await requete<{
    id: string; type: string; statut: string; debut: string; fin: string; client: string | null; adresse: string | null; cp: string | null; ville: string | null;
    produit: string | null; qte_aero: number | null; qte_destrat: number | null; qte_led: number | null; qte_produit_1: number | null; surface: number | null;
    photos: boolean; docs: number; facture: string | null; montant: string | null; bon: string | null;
  }>(
    `select i.id::text, i.type::text, i.statut, to_char(i.date_debut_prevue,'YYYY-MM-DD') debut, to_char(coalesce(i.date_fin_prevue,i.date_debut_prevue),'YYYY-MM-DD') fin,
            d.nom_entreprise client, d.adresse_travaux adresse, d.code_postal cp, d.ville, d.type_produit produit,
            d.qte_aero::float, d.qte_destrat::float, d.qte_led::float, d.qte_produit_1::float, d.surface_m2::float surface,
            coalesce(i.photos_certificall,false) photos, coalesce(array_length(i.documents_fin,1),0) docs, i.facture_poseur facture, i.facture_montant_ht montant,
            (select b.numero from bons_commande b where b.intervention_id = i.id and b.statut <> 'refuse' limit 1) bon
     from interventions i left join dossiers d on d.airtable_id = i.dossier_airtable_id
     where i.poseur_id = $1 and i.statut <> 'annulee' and (i.statut <> 'validee' or i.date_debut_prevue > current_date - 60)
     order by case i.statut when 'demarree' then 0 when 'terminee' then 1 when 'planifiee' then 2 else 3 end, i.date_debut_prevue`,
    [moi.poseur_id],
  );

  return (
    <main style={{ maxWidth: 900, margin: "0 auto", padding: "24px 16px 40px", display: "flex", flexDirection: "column", gap: 16 }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-couleur.png" alt="SunnyGo" style={{ width: 150 }} />
        <div className="note">Connecté : {moi.nom}</div>
      </header>
      <h1>Mes chantiers</h1>
      <p className="note" style={{ margin: 0 }}>
        Pour chaque chantier : signalez le démarrage, puis la fin avec la quantité posée. Déposez ensuite les documents de fin de chantier,
        cochez « Photos Certificall faites » et déposez votre facture (avec le n° du bon de commande et la mention « Autoliquidation »).
      </p>
      {chantiers.length === 0 && <div className="carte">Aucun chantier planifié pour le moment.</div>}
      {chantiers.map((c) => {
        const qte = c.qte_aero ? `${fmtNombre(c.qte_aero)} aérothermes · ${fmtNombre(c.qte_destrat)} destrats` : c.qte_led ? `${fmtNombre(c.qte_led)} LED` : c.qte_produit_1 ? `${fmtNombre(c.qte_produit_1)} ${c.produit?.toLowerCase()}` : c.surface ? `${fmtNombre(c.surface)} m²` : "";
        return (
          <article key={c.id} className="carte" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <div>
                <h2 style={{ fontSize: 18 }}>{c.type === "vt" ? "Visite technique" : c.type === "sav" ? "SAV" : "Pose"} — {c.client}</h2>
                <div className="note">{[c.adresse, [c.cp, c.ville].filter(Boolean).join(" ")].filter(Boolean).join(", ")}</div>
                <div style={{ marginTop: 4 }}>Du {fmtDate(c.debut)} au {fmtDate(c.fin)} {qte && `· ${qte}`} {c.bon && <span className="note">· bon {c.bon}</span>}</div>
              </div>
              <Badge type={STATUTS[c.statut]?.t ?? "info"}>{STATUTS[c.statut]?.l ?? c.statut}</Badge>
            </div>

            {c.statut === "planifiee" && <div><BoutonAction libelle="Chantier démarré" action={demarrer.bind(null, c.id)} /></div>}
            {(c.statut === "planifiee" || c.statut === "demarree") && (
              <Formulaire action={terminer.bind(null, c.id)} bouton="Chantier terminé">
                <label style={styleEtiquette}>Quantité réellement posée<input name="quantite" inputMode="decimal" style={styleChamp} required /></label>
              </Formulaire>
            )}

            {(c.statut === "terminee" || c.statut === "validee") && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
                <span>Documents de fin de chantier : <strong>{c.docs}</strong></span>
                <Televersement libelle="Ajouter un document" preparer={preparerDepot.bind(null, c.id, "fin")} enregistrer={enregistrerDocumentFin.bind(null, c.id)} />
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  Photos Certificall : <strong style={{ color: c.photos ? "var(--vert)" : "var(--rouge)" }}>{c.photos ? "faites" : "non"}</strong>
                  {c.statut !== "validee" && <BoutonAction secondaire libelle={c.photos ? "Décocher" : "Photos Certificall faites"} action={cocherCertificall.bind(null, c.id, !c.photos)} />}
                </span>
              </div>
            )}

            {(c.statut === "terminee" || c.statut === "validee") && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end" }}>
                <Formulaire action={enregistrerFacture.bind(null, c.id)} bouton="Enregistrer le montant">
                  <label style={styleEtiquette}>Montant HT de ma facture (€)<input name="montant" inputMode="decimal" style={styleChamp} defaultValue={c.montant ?? ""} /></label>
                </Formulaire>
                <Televersement libelle={c.facture ? "Remplacer la facture" : "Déposer ma facture (PDF)"} accept="application/pdf" preparer={preparerDepot.bind(null, c.id, "facture")} enregistrer={enregistrerFichierFacture.bind(null, c.id)} />
              </div>
            )}
          </article>
        );
      })}
    </main>
  );
}
