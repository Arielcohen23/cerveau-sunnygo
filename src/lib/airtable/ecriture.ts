import "server-only";
import { requete } from "../db";
import { BASE_ID, CHAMPS_ECRITURE, TABLE_CLIENT } from "./champs";

type ChampAutorise = keyof typeof CHAMPS_ECRITURE;

/**
 * Écrit dans la fiche Client d'Airtable, uniquement dans les champs autorisés (CHAMPS_ECRITURE).
 * Une fiche à la fois, jamais de modification de masse. Chaque écriture est tracée dans le journal
 * avec l'ancienne et la nouvelle valeur. Sans token (développement local), rien n'est envoyé.
 */
export async function ecrireDansAirtable(
  dossierId: string,
  valeurs: Partial<Record<ChampAutorise, string | null>>,
  qui: string | null,
  motif: string,
): Promise<{ ok: boolean; message: string }> {
  const champs: Record<string, string | null> = {};
  for (const [cle, v] of Object.entries(valeurs)) {
    const id = CHAMPS_ECRITURE[cle as ChampAutorise];
    if (!id) throw new Error(`Champ Airtable non autorisé : ${cle}`);
    champs[id] = v;
  }
  if (Object.keys(champs).length === 0) return { ok: true, message: "rien à écrire" };

  const [avant] = await requete<{ statut_finalisation: string | null; date_vt: string | null; date_installation: string | null }>(
    "select statut_finalisation, date_vt::text, date_installation::text from dossiers where airtable_id = $1",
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
    await requete(
      `update dossiers set
         statut_finalisation = coalesce($2, statut_finalisation),
         date_vt = coalesce($3::timestamptz, date_vt),
         date_installation = coalesce($4::timestamptz, date_installation)
       where airtable_id = $1`,
      [dossierId, valeurs.statutFinalisation ?? null, valeurs.dateVt ?? null, valeurs.dateInstallation ?? null],
    );
  }
  return { ok, message };
}
