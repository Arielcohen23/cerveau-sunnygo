"use server";
import { revalidatePath } from "next/cache";
import { erreur, exiger, idJournal, type Retour } from "@/lib/acces";
import { recalculerAlertes } from "@/lib/cerveau";
import { requete } from "@/lib/db";

const nombre = (v: FormDataEntryValue | null): number | null => {
  const s = String(v ?? "").replace(/\s/g, "").replace(",", ".");
  if (s === "") return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) throw new Error(`Valeur invalide : ${String(v)}`);
  return n;
};

async function apres(qui: string | null, action: string, objet: string, valeurs: unknown) {
  await requete("insert into journal (qui, action, objet_type, objet_id, apres) values ($1,$2,'parametre',$3,$4)", [qui, action, objet, JSON.stringify(valeurs)]);
  try {
    await recalculerAlertes();
  } catch {
    // recalcul à la prochaine synchro
  }
  revalidatePath("/parametres");
}

export async function majFamille(code: string, _: Retour | null, form: FormData): Promise<Retour> {
  try {
    const moi = await exiger(["direction"]);
    const parJour = nombre(form.get("par_jour"));
    const delai = nombre(form.get("delai_encaissement_j"));
    const jours = parJour && parJour > 0 ? 1 / parJour : null;
    await requete("update familles set jours_par_unite = $2, delai_encaissement_j = coalesce($3, delai_encaissement_j), responsable_commande = $4 where code = $1",
      [code, jours, delai, String(form.get("responsable") ?? "") || null]);
    await apres(idJournal(moi), "rendement_famille", code, { parJour, delai });
    return { ok: true, message: "Enregistré." };
  } catch (e) {
    return erreur(e);
  }
}

export async function majArticle(id: string, _: Retour | null, form: FormData): Promise<Retour> {
  try {
    const moi = await exiger(["direction"]);
    const v = {
      prix: nombre(form.get("prix_achat")), fab: nombre(form.get("delai_fabrication_j")) ?? 0, transport: nombre(form.get("delai_transport_j")) ?? 0,
      douane: nombre(form.get("delai_douane_j")) ?? 0, lot: nombre(form.get("taille_lot")), securite: nombre(form.get("stock_securite")) ?? 0,
    };
    await requete(
      `update references_articles set prix_achat=$2, delai_fabrication_j=$3, delai_transport_j=$4, delai_douane_j=$5, taille_lot=$6, stock_securite=$7 where id = $1`,
      [id, v.prix, v.fab, v.transport, v.douane, v.lot, v.securite],
    );
    await apres(idJournal(moi), "article", id, v);
    return { ok: true, message: "Enregistré." };
  } catch (e) {
    return erreur(e);
  }
}

export async function majTarif(id: string, _: Retour | null, form: FormData): Promise<Retour> {
  try {
    const moi = await exiger(["direction"]);
    const prix = nombre(form.get("prix_ht"));
    if (prix === null) throw new Error("Indiquez un prix.");
    await requete("update tarifs_poseurs set prix_ht = $2 where id = $1", [id, prix]);
    await apres(idJournal(moi), "tarif_poseur", id, { prix });
    return { ok: true, message: "Enregistré." };
  } catch (e) {
    return erreur(e);
  }
}

export async function majCouts(_: Retour | null, form: FormData): Promise<Retour> {
  try {
    const moi = await exiger(["direction"]);
    const [p] = await requete<{ valeur: Record<string, number | null> }>("select valeur from parametres where cle = 'couts'");
    const v: Record<string, number | null> = { ...(p?.valeur ?? {}) };
    for (const k of Object.keys(v)) if (form.has(k)) v[k] = nombre(form.get(k));
    await requete("update parametres set valeur = $1 where cle = 'couts'", [JSON.stringify(v)]);
    await apres(idJournal(moi), "couts_reference", "couts", v);
    return { ok: true, message: "Coûts enregistrés." };
  } catch (e) {
    return erreur(e);
  }
}
