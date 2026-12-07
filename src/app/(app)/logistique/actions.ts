"use server";
import { revalidatePath } from "next/cache";
import { erreur, exiger, idJournal, type Retour } from "@/lib/acces";
import { recalculerAlertes } from "@/lib/cerveau";
import { requete } from "@/lib/db";

/** Inventaire : on saisit la quantité comptée, le Cerveau enregistre l'écart comme mouvement « inventaire ». */
export async function saisirInventaire(_: Retour | null, form: FormData): Promise<Retour> {
  try {
    const moi = await exiger(["direction", "technique"]);
    const article = String(form.get("article_id") ?? "");
    const lieu = String(form.get("lieu_id") ?? "");
    const compte = Number(form.get("quantite"));
    if (!/^[0-9a-f-]{36}$/.test(article) || !/^[0-9a-f-]{36}$/.test(lieu)) throw new Error("Choisissez l'article et le lieu.");
    if (!Number.isFinite(compte) || compte < 0) throw new Error("Quantité comptée invalide.");
    const [s] = await requete<{ q: string }>("select coalesce(sum(quantite),0)::text q from mouvements_stock where article_id = $1 and lieu_id = $2", [article, lieu]);
    const ecart = compte - Number(s.q);
    if (ecart === 0) return { ok: true, message: "Aucun écart : stock confirmé." };
    await requete(
      "insert into mouvements_stock (article_id, lieu_id, type, quantite, commentaire, saisi_par) values ($1,$2,'inventaire',$3,$4,$5)",
      [article, lieu, ecart, `Inventaire : ${compte} comptés (écart ${ecart > 0 ? "+" : ""}${ecart})`, idJournal(moi)],
    );
    try {
      await recalculerAlertes();
    } catch {
      // recalcul à la prochaine synchro
    }
    revalidatePath("/logistique");
    revalidatePath("/stocks");
    return { ok: true, message: `Inventaire enregistré (écart ${ecart > 0 ? "+" : ""}${ecart}).` };
  } catch (e) {
    return erreur(e);
  }
}

export async function enregistrerLieu(id: string | null, _: Retour | null, form: FormData): Promise<Retour> {
  try {
    await exiger(["direction", "technique"]);
    const nom = String(form.get("nom") ?? "").trim();
    const adresse = String(form.get("adresse") ?? "").trim() || null;
    if (!nom) throw new Error("Indiquez le nom du lieu.");
    if (id) await requete("update lieux_stockage set nom = $2, adresse = $3 where id = $1", [id, nom, adresse]);
    else await requete("insert into lieux_stockage (nom, adresse, type) values ($1,$2,'depot')", [nom, adresse]);
    revalidatePath("/logistique");
    return { ok: true, message: "Lieu enregistré." };
  } catch (e) {
    return erreur(e);
  }
}
