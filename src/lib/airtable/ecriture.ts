import "server-only";
import { requete } from "../db";
import { BASE_ID, CHAMPS_ECRITURE, TABLE_CLIENT, type ChampEcriture } from "./champs";

export type ChampAutorise = keyof typeof CHAMPS_ECRITURE;
export type ValeurEcriture = string | number | null;

/**
 * Écrit dans la fiche Client d'Airtable, uniquement dans les champs autorisés (CHAMPS_ECRITURE).
 * Une fiche à la fois, jamais de modification de masse. Chaque écriture est tracée dans le journal
 * avec l'ancienne et la nouvelle valeur. Sans token (développement local), rien n'est envoyé.
 */
export async function ecrireDansAirtable(
  dossierId: string,
  valeurs: Partial<Record<ChampAutorise, ValeurEcriture>>,
  qui: string | null,
  motif: string,
): Promise<{ ok: boolean; message: string }> {
  const champs: Record<string, ValeurEcriture> = {};
  const defs: [string, ChampEcriture, ValeurEcriture][] = [];
  for (const [cle, v] of Object.entries(valeurs)) {
    const def = (CHAMPS_ECRITURE as Record<string, ChampEcriture>)[cle];
    if (!def) throw new Error(`Champ Airtable non autorisé : ${cle}`);
    if (v === undefined) continue;
    champs[def.id] = v;
    defs.push([cle, def, v]);
  }
  if (defs.length === 0) return { ok: true, message: "rien à écrire" };

  // Colonnes issues d'une liste fixe du code (jamais d'une saisie) : pas de risque d'injection.
  const colonnes = [...new Set(defs.map(([, d]) => d.colonne))];
  const [avant] = await requete<Record<string, unknown>>(
    `select ${colonnes.map((c) => `${c}::text as ${c}`).join(", ")} from dossiers where airtable_id = $1`,
    [dossierId],
  );

  const token = process.env.AIRTABLE_TOKEN;
  let ok = false;
  let message = "";
  if (!token) {
    message = "AIRTABLE_TOKEN absent : écriture simulée";
  } else {
    const rep = await fetch(`https://api.airtable.com/v0/${process.env.AIRTABLE_BASE_ID || BASE_ID}/${TABLE_CLIENT}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ records: [{ id: dossierId, fields: champs }], typecast: false }),
      cache: "no-store",
    });
    ok = rep.ok;
    message = rep.ok ? "écrit dans Airtable" : `Airtable ${rep.status} : ${(await rep.text()).slice(0, 300)}`;
  }

  await requete(
    "insert into journal (qui, action, objet_type, objet_id, avant, apres) values ($1, $2, 'dossier', $3, $4, $5)",
    [qui, `airtable:${motif}${ok ? "" : " (échec)"}`, dossierId, JSON.stringify(avant ?? {}), JSON.stringify({ ...valeurs, resultat: message })],
  );

  if (ok) {
    // Reflète tout de suite la modification dans la copie locale.
    // Un champ « forcé » vidé laisse la formule Airtable recalculer : la synchro suivante corrigera la copie.
    const maj = defs.filter(([, d, v]) => !(d.surcharge && v === null));
    if (maj.length) {
      const sets = maj.map(([, d], i) => `${d.colonne} = $${i + 2}${d.type === "date" ? "::timestamptz" : d.type === "nombre" ? "::numeric" : ""}`);
      await requete(`update dossiers set ${sets.join(", ")} where airtable_id = $1`, [dossierId, ...maj.map(([, , v]) => v)]);
    }
  }
  return { ok, message };
}
