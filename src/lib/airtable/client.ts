/**
 * Lecture de la table Client via l'API REST officielle d'Airtable.
 * Documentation : https://airtable.com/developers/web/api/list-records
 * Le token (AIRTABLE_TOKEN) reste côté serveur.
 */
import { BASE_ID, CHAMPS, TABLE_CLIENT } from "./champs";
import type { ValeursAirtable } from "./mapping";

interface PageAirtable {
  records: { id: string; fields: ValeursAirtable }[];
  offset?: string;
}

export async function lireClientsDevisSignes(): Promise<{ id: string; fields: ValeursAirtable }[]> {
  const token = process.env.AIRTABLE_TOKEN;
  if (!token) throw new Error("AIRTABLE_TOKEN manquant");
  const base = process.env.AIRTABLE_BASE_ID || BASE_ID;
  const tous: { id: string; fields: ValeursAirtable }[] = [];
  let offset: string | undefined;

  do {
    const p = new URLSearchParams();
    p.set("returnFieldsByFieldId", "true");
    p.set("pageSize", "100");
    // Le filtre s'écrit avec le nom du champ (exigence de filterByFormula).
    p.set("filterByFormula", `TRIM({Statut Conversion}) = "Devis signé"`);
    for (const id of Object.values(CHAMPS)) p.append("fields[]", id);
    if (offset) p.set("offset", offset);

    const rep = await fetch(`https://api.airtable.com/v0/${base}/${TABLE_CLIENT}?${p}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (rep.status === 429) {
      // Limite de 5 requêtes/seconde par base : on attend puis on réessaie.
      await new Promise((r) => setTimeout(r, 30_000));
      continue;
    }
    if (!rep.ok) throw new Error(`Airtable ${rep.status} : ${await rep.text()}`);
    const page = (await rep.json()) as PageAirtable;
    tous.push(...page.records);
    offset = page.offset;
    await new Promise((r) => setTimeout(r, 220));
  } while (offset);

  return tous;
}
