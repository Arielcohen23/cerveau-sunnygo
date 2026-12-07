import type { ClientBase } from "pg";

/**
 * Géolocalisation des dossiers sans coordonnées, via la Base Adresse Nationale (API publique et gratuite de l'État).
 * Documentation : https://adresse.data.gouv.fr/outils/api-doc/adresse
 * Les coordonnées sont stockées dans la base du Cerveau uniquement (rien n'est écrit dans Airtable).
 */
export async function geocoderDossiers(db: Pick<ClientBase, "query">, limite = 400): Promise<number> {
  const { rows } = await db.query<{ airtable_id: string; adresse_travaux: string | null; code_postal: string | null; ville: string | null }>(
    `select airtable_id, adresse_travaux, code_postal, ville from dossiers
     where actif and latitude is null and (adresse_travaux is not null or ville is not null)
     limit $1`,
    [limite],
  );
  let trouves = 0;
  for (const d of rows) {
    const q = [d.adresse_travaux, d.code_postal, d.ville].filter(Boolean).join(" ").slice(0, 200);
    const p = new URLSearchParams({ q, limit: "1" });
    if (d.code_postal && /^\d{5}$/.test(d.code_postal.trim())) p.set("postcode", d.code_postal.trim());
    try {
      const rep = await fetch(`https://api-adresse.data.gouv.fr/search/?${p}`, { cache: "no-store" });
      if (!rep.ok) continue;
      const json = (await rep.json()) as { features?: { geometry: { coordinates: [number, number] }; properties: { score: number } }[] };
      const f = json.features?.[0];
      if (!f || f.properties.score < 0.4) continue;
      const [lng, lat] = f.geometry.coordinates;
      await db.query("update dossiers set latitude = $1, longitude = $2 where airtable_id = $3", [lat, lng, d.airtable_id]);
      trouves++;
    } catch {
      // On réessaiera à la prochaine synchro.
    }
    await new Promise((r) => setTimeout(r, 60)); // limite de l'API : 50 requêtes/seconde
  }
  return trouves;
}
