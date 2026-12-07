import type { ClientBase } from "pg";
import { versDossier, type Dossier, type ValeursAirtable } from "./airtable/mapping";

const COLONNES: (keyof Dossier)[] = [
  "airtable_id", "nom_entreprise", "type_produit", "famille", "statut_conversion", "statut_finalisation",
  "statut_admin", "statut_facturation", "type_entreprise", "adresse_travaux", "code_postal", "ville",
  "latitude", "longitude", "surface_m2", "qte_aero", "qte_destrat", "qte_produit_1", "qte_led", "qte_led_reel",
  "qte_vmc", "reference_produit", "secteur_poseurs", "date_signature", "date_vt", "date_installation",
  "date_envoi_facturation", "montant_prime_ht", "actif",
];

export interface ResultatSynchro {
  lus: number;
  actifs: number;
  sortis: number;
}

/**
 * Met à jour la copie locale des dossiers Client.
 * - insère ou met à jour chaque dossier lu (clé : identifiant Airtable) ;
 * - les dossiers qui ne sont plus « Devis signé » restent en base mais passent inactifs (jamais supprimés).
 * N'écrit rien dans Airtable.
 */
export async function synchroniserDossiers(
  db: ClientBase,
  enregistrements: { id: string; fields: ValeursAirtable }[],
): Promise<ResultatSynchro> {
  const dossiers = enregistrements.map((r) => versDossier(r.id, r.fields));
  const placeholders = COLONNES.map((_, i) => `$${i + 1}`).join(", ");
  // Les coordonnées trouvées par géocodage sont conservées tant qu'Airtable n'en fournit pas.
  const maj = COLONNES.filter((c) => c !== "airtable_id")
    .map((c) => (c === "latitude" || c === "longitude" ? `${c} = coalesce(excluded.${c}, dossiers.${c})` : `${c} = excluded.${c}`))
    .join(", ");
  const sql = `insert into dossiers (${COLONNES.join(", ")}, donnees_brutes, synchro_le)
    values (${placeholders}, $${COLONNES.length + 1}, now())
    on conflict (airtable_id) do update set ${maj}, donnees_brutes = excluded.donnees_brutes, synchro_le = now()`;

  for (let i = 0; i < dossiers.length; i++) {
    const d = dossiers[i];
    await db.query(sql, [...COLONNES.map((c) => d[c]), JSON.stringify(enregistrements[i].fields)]);
  }

  const ids = dossiers.map((d) => d.airtable_id);
  const sortis = await db.query(
    "update dossiers set actif = false, synchro_le = now() where actif and not (airtable_id = any($1))",
    [ids],
  );
  return { lus: dossiers.length, actifs: dossiers.filter((d) => d.actif).length, sortis: sortis.rowCount ?? 0 };
}
