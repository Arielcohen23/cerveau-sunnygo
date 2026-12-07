"use server";
import { revalidatePath } from "next/cache";
import { erreur, exiger, idJournal, type Retour } from "@/lib/acces";
import { requete } from "@/lib/db";

/** Mise à jour du solde bancaire de départ (direction uniquement). */
export async function majSoldeDepart(_: Retour | null, form: FormData): Promise<Retour> {
  try {
    const moi = await exiger(["direction"]);
    const montant = Number(String(form.get("montant") ?? "").replace(/\s/g, "").replace(",", "."));
    const date = String(form.get("date") ?? "");
    if (!Number.isFinite(montant)) throw new Error("Montant invalide.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Date invalide.");
    const [avant] = await requete<{ valeur: unknown }>("select valeur from parametres where cle = 'tresorerie_depart'");
    await requete(
      "insert into parametres (cle, valeur, libelle) values ('tresorerie_depart', $1, 'Solde de trésorerie de départ') on conflict (cle) do update set valeur = excluded.valeur",
      [JSON.stringify({ montant, date })],
    );
    await requete("insert into journal (qui, action, objet_type, objet_id, avant, apres) values ($1,'solde_depart','parametre','tresorerie_depart',$2,$3)", [idJournal(moi), JSON.stringify(avant?.valeur ?? null), JSON.stringify({ montant, date })]);
    revalidatePath("/tresorerie");
    return { ok: true, message: "Solde enregistré." };
  } catch (e) {
    return erreur(e);
  }
}

export async function majTauxUsd(_: Retour | null, form: FormData): Promise<Retour> {
  try {
    await exiger(["direction"]);
    const t = Number(String(form.get("taux") ?? "").replace(",", "."));
    if (!Number.isFinite(t) || t <= 0 || t > 2) throw new Error("Taux invalide.");
    await requete("update parametres set valeur = $1 where cle = 'taux_usd_eur'", [JSON.stringify(t)]);
    revalidatePath("/tresorerie");
    return { ok: true, message: "Taux enregistré." };
  } catch (e) {
    return erreur(e);
  }
}
