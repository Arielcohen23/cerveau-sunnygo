"use server";
import { revalidatePath } from "next/cache";
import { erreur, exiger, idJournal, type Retour } from "@/lib/acces";
import { CHAMPS_ECRITURE, STATUTS_FINALISATION, type ChampEcriture } from "@/lib/airtable/champs";
import { ecrireDansAirtable, type ChampAutorise, type ValeurEcriture } from "@/lib/airtable/ecriture";
import { recalculerAlertes } from "@/lib/cerveau";
import { requete } from "@/lib/db";

function lire(def: ChampEcriture, brut: string): ValeurEcriture {
  const s = brut.trim();
  if (s === "") return null;
  switch (def.type) {
    case "nombre": {
      const n = Number(s.replace(/\s/g, "").replace(",", "."));
      if (!Number.isFinite(n)) throw new Error(`${def.libelle} : « ${brut} » n'est pas un nombre.`);
      if (def.colonne !== "latitude" && def.colonne !== "longitude" && n < 0) throw new Error(`${def.libelle} : valeur négative refusée.`);
      return n;
    }
    case "date":
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error(`${def.libelle} : date invalide.`);
      return s;
    case "choix":
      if (!STATUTS_FINALISATION.includes(s)) throw new Error(`${def.libelle} : choix inconnu dans Airtable.`);
      return s;
    default:
      return s;
  }
}

/**
 * Enregistre les modifications de la fiche chantier dans Airtable.
 * Seuls les champs autorisés et réellement modifiés sont envoyés, en une seule écriture tracée au journal.
 */
export async function majFiche(dossierId: string, _: Retour | null, form: FormData): Promise<Retour> {
  try {
    const moi = await exiger(["direction", "technique", "admin"]);
    const defs = CHAMPS_ECRITURE as Record<string, ChampEcriture>;
    const cles = Object.keys(defs).filter((k) => form.has(k));
    if (!cles.length) return { ok: true, message: "Rien à enregistrer." };

    const [actuel] = await requete<Record<string, string | null>>(
      `select ${cles
        .map((k) => (defs[k].type === "date" ? `to_char(${defs[k].colonne} at time zone 'Europe/Paris','YYYY-MM-DD')` : `${defs[k].colonne}::text`) + ` as "${k}"`)
        .join(", ")} from dossiers where airtable_id = $1`,
      [dossierId],
    );
    if (!actuel) throw new Error("Dossier introuvable.");

    const changements: Partial<Record<ChampAutorise, ValeurEcriture>> = {};
    for (const k of cles) {
      const v = lire(defs[k], String(form.get(k) ?? ""));
      const avant = actuel[k] === null ? null : defs[k].type === "nombre" ? Number(actuel[k]) : actuel[k];
      if (v === avant) continue;
      // Airtable attend une date-heure : 8 h, heure de Paris, comme le planning.
      changements[k as ChampAutorise] = defs[k].type === "date" && typeof v === "string" ? `${v}T08:00:00+01:00` : v;
    }
    if (!Object.keys(changements).length) return { ok: true, message: "Aucune modification." };

    const r = await ecrireDansAirtable(dossierId, changements, idJournal(moi), "fiche_chantier");
    if (!r.ok) return { ok: false, message: `Airtable n'a pas accepté la modification : ${r.message}` };
    try {
      await recalculerAlertes();
    } catch {
      // recalcul à la prochaine synchro
    }
    revalidatePath(`/chantiers/${dossierId}`);
    revalidatePath("/chantiers");
    const noms = Object.keys(changements).map((k) => defs[k].libelle.toLowerCase());
    return { ok: true, message: `Enregistré dans Airtable : ${noms.join(", ")}.` };
  } catch (e) {
    return erreur(e);
  }
}
