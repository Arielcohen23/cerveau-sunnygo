"use server";
import { revalidatePath } from "next/cache";
import { erreur, exiger, idJournal, type Retour } from "@/lib/acces";
import { requete } from "@/lib/db";
import { autorisationDepot, lienTemporaire } from "@/lib/stockage";

const LOTS = ["A", "B", "C", "D"];
const STATUTS = ["brouillon", "en_signature", "signe", "suspendu", "resilie"];

export async function creerContrat(_: Retour | null, form: FormData): Promise<Retour> {
  try {
    const moi = await exiger(["direction"]);
    const poseurId = String(form.get("poseur_id") ?? "");
    const lots = LOTS.filter((l) => form.get(`lot_${l}`) === "on");
    const garantie = form.get("garantie") === "caution" ? "caution" : "delegation";
    if (!/^[0-9a-f-]{36}$/.test(poseurId)) throw new Error("Choisissez un poseur.");
    if (lots.length === 0) throw new Error("Cochez au moins un lot.");
    const deja = await requete("select 1 from contrats where poseur_id = $1 and statut in ('brouillon','en_signature','signe')", [poseurId]);
    if (deja.length) throw new Error("Ce poseur a déjà un contrat en cours.");
    const [c] = await requete<{ id: string; numero: string }>(
      "insert into contrats (numero, poseur_id, lots, garantie) values (prochain_numero('SG-ST'), $1, $2, $3) returning id::text, numero",
      [poseurId, lots, garantie],
    );
    await requete("insert into journal (qui, action, objet_type, objet_id, apres) values ($1,'creation_contrat','contrat',$2,$3)", [idJournal(moi), c.id, JSON.stringify({ lots, garantie })]);
    revalidatePath("/contrats");
    return { ok: true, message: `Contrat ${c.numero} créé.` };
  } catch (e) {
    return erreur(e);
  }
}

export async function changerStatutContrat(id: string, statut: string): Promise<Retour> {
  try {
    const moi = await exiger(["direction"]);
    if (!STATUTS.includes(statut)) throw new Error("Statut inconnu.");
    await requete(
      `update contrats set statut = $2,
         date_envoi = case when $2 = 'en_signature' then current_date else date_envoi end,
         date_signature = case when $2 = 'signe' then current_date else date_signature end,
         date_echeance = case when $2 = 'signe' then current_date + interval '1 year' else date_echeance end
       where id = $1`,
      [id, statut],
    );
    await requete("insert into journal (qui, action, objet_type, objet_id, apres) values ($1,'statut_contrat','contrat',$2,$3)", [idJournal(moi), id, JSON.stringify({ statut })]);
    revalidatePath("/contrats");
    return { ok: true, message: "Statut mis à jour." };
  } catch (e) {
    return erreur(e);
  }
}

export async function preparerDepotContrat(id: string, nom: string) {
  try {
    await exiger(["direction"]);
    return await autorisationDepot(`contrats/${id}`, nom);
  } catch (e) {
    return { erreur: e instanceof Error ? e.message : String(e) };
  }
}

export async function enregistrerContratSigne(id: string, chemin: string): Promise<Retour> {
  try {
    await exiger(["direction"]);
    if (!chemin.startsWith(`contrats/${id}/`)) throw new Error("Chemin invalide.");
    await requete("update contrats set fichier = $2 where id = $1", [id, chemin]);
    revalidatePath("/contrats");
    return { ok: true, message: "Contrat signé enregistré." };
  } catch (e) {
    return erreur(e);
  }
}

export async function ouvrirContrat(id: string): Promise<string | null> {
  await exiger(["direction", "technique"]);
  const [c] = await requete<{ fichier: string | null }>("select fichier from contrats where id = $1", [id]);
  return c?.fichier ? lienTemporaire(c.fichier) : null;
}

export async function changerStatutBon(id: string, statut: "envoye" | "accepte" | "refuse"): Promise<Retour> {
  try {
    const moi = await exiger(["direction", "technique"]);
    await requete(
      `update bons_commande set statut = $2,
         date_emission = case when $2 = 'envoye' then current_date else date_emission end,
         date_limite_reponse = case when $2 = 'envoye' then now() + interval '48 hours' else date_limite_reponse end,
         date_reponse = case when $2 in ('accepte','refuse') then now() else date_reponse end
       where id = $1`,
      [id, statut],
    );
    await requete("insert into journal (qui, action, objet_type, objet_id, apres) values ($1,'statut_bon','bon_commande',$2,$3)", [idJournal(moi), id, JSON.stringify({ statut })]);
    revalidatePath("/contrats");
    return { ok: true, message: "Bon de commande mis à jour." };
  } catch (e) {
    return erreur(e);
  }
}
