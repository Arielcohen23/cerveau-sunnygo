import "server-only";
import { lireClientsDevisSignes } from "./airtable/client";
import { recalculerAlertes } from "./cerveau";
import { pool, transaction } from "./db";
import { geocoderDossiers } from "./geocodage";
import { synchroniserDossiers, type ResultatSynchro } from "./synchro";

export type BilanSynchro = ResultatSynchro & { geocodes: number; alertes: number };

/**
 * Synchro complète : lecture Airtable → dossiers, géolocalisation, recalcul des alertes.
 * Utilisée par la tâche planifiée et par le bouton « Synchroniser maintenant ». Lecture seule côté Airtable.
 */
export async function executerSynchro(declenchePar: string): Promise<BilanSynchro> {
  const { rows } = await pool().query<{ id: number }>(
    "insert into synchro_airtable (sens, detail) values ('lecture', $1) returning id",
    [`déclenchée par ${declenchePar}`],
  );
  const idSynchro = rows[0].id;
  try {
    const enregistrements = await lireClientsDevisSignes();
    const r = await transaction((db) => synchroniserDossiers(db, enregistrements));
    const geocodes = await geocoderDossiers(pool());
    const alertes = await recalculerAlertes();
    await pool().query("update synchro_airtable set fin = now(), lus = $1, erreurs = 0, detail = $2 where id = $3", [
      r.lus,
      `${r.actifs} dossiers au carnet, ${r.sortis} sortis, ${geocodes} géolocalisés, ${alertes.length} alertes (${declenchePar})`,
      idSynchro,
    ]);
    return { ...r, geocodes, alertes: alertes.length };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await pool().query("update synchro_airtable set fin = now(), erreurs = 1, detail = $1 where id = $2", [
      message.slice(0, 2000),
      idSynchro,
    ]);
    throw e;
  }
}
