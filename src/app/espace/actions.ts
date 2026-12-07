"use server";
import { revalidatePath } from "next/cache";
import { erreur, type Retour } from "@/lib/acces";
import { ecrireDansAirtable } from "@/lib/airtable/ecriture";
import { requete } from "@/lib/db";
import { autorisationDepot } from "@/lib/stockage";
import { utilisateurCourant } from "@/lib/supabase/server";

/** Le poseur connecté ne peut agir que sur ses propres interventions. */
async function maIntervention(id: string) {
  const moi = await utilisateurCourant();
  if (!moi || moi.role !== "poseur" || !moi.poseur_id) throw new Error("Espace réservé aux poseurs.");
  const [i] = await requete<{ id: string; statut: string; type: string; dossier: string; client: string | null; photos: boolean; docs: number }>(
    `select i.id::text, i.statut, i.type::text, i.dossier_airtable_id dossier, d.nom_entreprise client,
            coalesce(i.photos_certificall,false) photos, coalesce(array_length(i.documents_fin,1),0) docs
     from interventions i left join dossiers d on d.airtable_id = i.dossier_airtable_id
     where i.id = $1 and i.poseur_id = $2`,
    [id, moi.poseur_id],
  );
  if (!i) throw new Error("Intervention introuvable.");
  return { moi, i };
}

/** Prévient l'équipe technique dans le Cerveau (alerte « info » adressée à Sofiane). */
async function prevenir(cle: string, probleme: string, interventionId: string) {
  await requete(
    `insert into alertes (code_regle, cle, probleme, criticite, responsable, objet_type, objet_id)
     values ('INFO_POSEUR', $1, $2, 'info', 'Sofiane', 'intervention', $3)
     on conflict (cle) do update set probleme = excluded.probleme, statut = 'ouverte', creee_le = now()`,
    [cle, probleme, interventionId],
  );
}

/**
 * Règle validée : l'installation passe en « Installation validé » dans Airtable dès que le poseur
 * a terminé, déposé ses documents de fin de chantier et coché « Photos Certificall faites ».
 */
async function validerSiComplet(id: string) {
  const [i] = await requete<{ statut: string; type: string; dossier: string; photos: boolean; docs: number; client: string | null }>(
    `select i.statut, i.type::text, i.dossier_airtable_id dossier, coalesce(i.photos_certificall,false) photos,
            coalesce(array_length(i.documents_fin,1),0) docs, d.nom_entreprise client
     from interventions i left join dossiers d on d.airtable_id = i.dossier_airtable_id where i.id = $1`,
    [id],
  );
  if (!i || i.statut !== "terminee" || i.type !== "pose" || !i.photos || i.docs === 0) return;
  await requete("update interventions set statut = 'validee' where id = $1", [id]);
  await ecrireDansAirtable(i.dossier, { statutFinalisation: "Installation validé" }, null, "validation_automatique_poseur");
  await prevenir(`VALIDE:${id}`, `${i.client ?? "Chantier"} : installation validée automatiquement (documents + photos Certificall)`, id);
}

export async function demarrer(id: string): Promise<Retour> {
  try {
    const { i } = await maIntervention(id);
    if (i.statut !== "planifiee") throw new Error("Ce chantier n'est pas en attente de démarrage.");
    await requete("update interventions set statut = 'demarree', demarre_le = now() where id = $1", [id]);
    await prevenir(`DEMARRE:${id}`, `${i.client ?? "Chantier"} : chantier démarré par le poseur`, id);
    revalidatePath("/espace");
    return { ok: true, message: "Démarrage enregistré." };
  } catch (e) {
    return erreur(e);
  }
}

export async function terminer(id: string, _: Retour | null, form: FormData): Promise<Retour> {
  try {
    const { i } = await maIntervention(id);
    if (!["planifiee", "demarree"].includes(i.statut)) throw new Error("Ce chantier est déjà terminé.");
    const q = Number(String(form.get("quantite") ?? "").replace(",", "."));
    if (!Number.isFinite(q) || q < 0) throw new Error("Indiquez la quantité posée.");
    await requete("update interventions set statut = 'terminee', termine_le = now() where id = $1", [id]);
    await requete(
      `insert into lignes_intervention (intervention_id, quantite_prevue, quantite_declaree)
       values ($1, 0, $2)`,
      [id, q],
    );
    await prevenir(`TERMINE:${id}`, `${i.client ?? "Chantier"} : chantier terminé (${q} posés déclarés)`, id);
    await validerSiComplet(id);
    revalidatePath("/espace");
    return { ok: true, message: "Fin de chantier enregistrée." };
  } catch (e) {
    return erreur(e);
  }
}

export async function cocherCertificall(id: string, fait: boolean): Promise<Retour> {
  try {
    await maIntervention(id);
    await requete("update interventions set photos_certificall = $2 where id = $1", [id, fait]);
    await validerSiComplet(id);
    revalidatePath("/espace");
    return { ok: true, message: "Enregistré." };
  } catch (e) {
    return erreur(e);
  }
}

export async function preparerDepot(id: string, nature: "fin" | "facture", nom: string) {
  try {
    await maIntervention(id);
    return await autorisationDepot(`interventions/${id}/${nature}`, nom);
  } catch (e) {
    return { erreur: e instanceof Error ? e.message : String(e) };
  }
}

export async function enregistrerDocumentFin(id: string, chemin: string): Promise<Retour> {
  try {
    await maIntervention(id);
    if (!chemin.startsWith(`interventions/${id}/fin/`)) throw new Error("Chemin invalide.");
    await requete("update interventions set documents_fin = array_append(coalesce(documents_fin,'{}'), $2) where id = $1", [id, chemin]);
    await validerSiComplet(id);
    revalidatePath("/espace");
    return { ok: true, message: "Document enregistré." };
  } catch (e) {
    return erreur(e);
  }
}

export async function enregistrerFacture(id: string, _: Retour | null, form: FormData): Promise<Retour> {
  try {
    const { i } = await maIntervention(id);
    const m = Number(String(form.get("montant") ?? "").replace(/\s/g, "").replace(",", "."));
    if (!Number.isFinite(m) || m <= 0) throw new Error("Indiquez le montant HT de la facture.");
    await requete("update interventions set facture_montant_ht = $2 where id = $1", [id, m]);
    await prevenir(`FACTURE:${id}`, `${i.client ?? "Chantier"} : facture poseur reçue (${m.toLocaleString("fr-FR")} € HT)`, id);
    revalidatePath("/espace");
    return { ok: true, message: "Montant enregistré." };
  } catch (e) {
    return erreur(e);
  }
}

export async function enregistrerFichierFacture(id: string, chemin: string): Promise<Retour> {
  try {
    await maIntervention(id);
    if (!chemin.startsWith(`interventions/${id}/facture/`)) throw new Error("Chemin invalide.");
    await requete("update interventions set facture_poseur = $2 where id = $1", [id, chemin]);
    revalidatePath("/espace");
    return { ok: true, message: "Facture enregistrée." };
  } catch (e) {
    return erreur(e);
  }
}
