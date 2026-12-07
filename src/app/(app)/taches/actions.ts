"use server";
import { revalidatePath } from "next/cache";
import { erreur, exiger, idJournal, type Retour } from "@/lib/acces";
import { requete } from "@/lib/db";

const COLONNES = ["urgent", "a_faire", "en_attente", "fait"];
const RESPONSABLES = ["Andy", "Ariel", "Sofiane", "Admin"];

export async function creerTache(_: Retour | null, form: FormData): Promise<Retour> {
  try {
    const moi = await exiger(["direction", "technique", "admin"]);
    const titre = String(form.get("titre") ?? "").trim();
    const colonne = String(form.get("colonne") ?? "a_faire");
    const responsable = String(form.get("responsable") ?? "");
    const echeance = String(form.get("echeance") ?? "");
    if (!titre) throw new Error("Indiquez la tâche.");
    if (!COLONNES.includes(colonne)) throw new Error("Colonne inconnue.");
    await requete(
      "insert into taches (titre, detail, responsable, colonne, echeance, cree_par) values ($1,$2,$3,$4,$5,$6)",
      [titre, String(form.get("detail") ?? "").trim() || null, RESPONSABLES.includes(responsable) ? responsable : null, colonne,
        /^\d{4}-\d{2}-\d{2}$/.test(echeance) ? echeance : null, idJournal(moi)],
    );
    revalidatePath("/taches");
    return { ok: true, message: "Tâche ajoutée." };
  } catch (e) {
    return erreur(e);
  }
}

export async function deplacerTache(id: string, colonne: string): Promise<Retour> {
  try {
    await exiger(["direction", "technique", "admin"]);
    if (!COLONNES.includes(colonne)) throw new Error("Colonne inconnue.");
    await requete("update taches set colonne = $2, fait_le = case when $2 = 'fait' then now() else null end where id = $1", [id, colonne]);
    revalidatePath("/taches");
    return { ok: true, message: "Tâche déplacée." };
  } catch (e) {
    return erreur(e);
  }
}

/** Transforme une alerte en tâche (une seule fois par alerte). */
export async function tacheDepuisAlerte(alerteId: string): Promise<Retour> {
  try {
    const moi = await exiger(["direction", "technique", "admin"]);
    const deja = await requete("select 1 from taches where alerte_id = $1 and colonne <> 'fait'", [alerteId]);
    if (deja.length) return { ok: true, message: "Déjà dans les tâches." };
    const [a] = await requete<{ probleme: string; solution: string | null; responsable: string | null; criticite: string; date_limite: string | null; objet_type: string | null; objet_id: string | null }>(
      "select probleme, solution, responsable, criticite, to_char(date_limite,'YYYY-MM-DD') date_limite, objet_type, objet_id from alertes where id = $1",
      [alerteId],
    );
    if (!a) throw new Error("Alerte introuvable.");
    await requete(
      `insert into taches (titre, detail, responsable, colonne, echeance, alerte_id, objet_type, objet_id, cree_par)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [a.probleme, a.solution, a.responsable, a.criticite === "critique" ? "urgent" : "a_faire", a.date_limite, alerteId, a.objet_type, a.objet_id, idJournal(moi)],
    );
    revalidatePath("/taches");
    revalidatePath("/alertes");
    return { ok: true, message: "Tâche créée." };
  } catch (e) {
    return erreur(e);
  }
}

export async function statutAlerte(alerteId: string, statut: "traitee" | "ignoree" | "ouverte"): Promise<Retour> {
  try {
    const moi = await exiger(["direction", "technique"]);
    await requete("update alertes set statut = $2, traitee_le = case when $2 = 'ouverte' then null else now() end where id = $1", [alerteId, statut]);
    await requete("insert into journal (qui, action, objet_type, objet_id, apres) values ($1,'statut_alerte','alerte',$2,$3)", [idJournal(moi), alerteId, JSON.stringify({ statut })]);
    revalidatePath("/alertes");
    revalidatePath("/");
    return { ok: true, message: "Alerte mise à jour." };
  } catch (e) {
    return erreur(e);
  }
}
