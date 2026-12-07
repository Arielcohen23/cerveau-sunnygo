/**
 * Import unique des poseurs (table Installateur d'Airtable) dans le Cerveau.
 * Ensuite, les poseurs se gèrent uniquement dans l'interface (décision du 05/12/2026).
 * Usage local : DATABASE_URL=... npx tsx scripts/import-installateurs.ts data/installateurs.json
 * Ré-exécutable sans doublon (clé : identifiant Airtable).
 */
import { readFileSync } from "node:fs";
import { Client } from "pg";

interface Installateur {
  id: string;
  entreprise: string;
  adresse: string | null;
  lat: number | null;
  lng: number | null;
  zone: string | null;
  produit: string | null;
  statut: string | null;
  capacite?: number;
}

const STATUTS: Record<string, string> = {
  "Opérationnel": "actif",
  "En discussion": "recrutement",
  "Pas disponible": "indisponible",
};

const FAMILLES: Record<string, string[]> = {
  "Led intérieur": ["LED"],
  "Aerotherme + destratificateur": ["AERO", "DESTRAT"],
  "Déshumidificateur": ["THERMITUBE"],
};

/** « 60 - 80 - 02 - 59 » → ['60','80','02','59'] ; « Toute la france » → null (national). */
function departements(zone: string | null): string[] | null {
  if (!zone) return null;
  const d = zone.match(/\b\d{2}\b/g);
  return d && d.length ? d : null;
}

async function main() {
  const fichier = process.argv[2] ?? "data/installateurs.json";
  const { records } = JSON.parse(readFileSync(fichier, "utf8")) as { records: Installateur[] };

  // Plusieurs poseurs partagent exactement la même position (adresse par défaut) : on la signale.
  const parPosition = new Map<string, number>();
  for (const r of records) if (r.lat !== null) parPosition.set(`${r.lat},${r.lng}`, (parPosition.get(`${r.lat},${r.lng}`) ?? 0) + 1);

  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  for (const r of records) {
    const douteuse = r.lat !== null && (parPosition.get(`${r.lat},${r.lng}`) ?? 0) >= 3;
    const deps = departements(r.zone);
    await db.query(
      `insert into poseurs (airtable_id, entreprise, adresse_depart, latitude, longitude, departements,
         deplacement_national, familles, statut, notes)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       on conflict (airtable_id) do update set entreprise = excluded.entreprise, adresse_depart = excluded.adresse_depart,
         latitude = excluded.latitude, longitude = excluded.longitude, departements = excluded.departements,
         deplacement_national = excluded.deplacement_national, familles = excluded.familles, statut = excluded.statut,
         notes = excluded.notes`,
      [
        r.id,
        r.entreprise.trim(),
        r.adresse,
        douteuse ? null : r.lat,
        douteuse ? null : r.lng,
        deps,
        deps === null,
        FAMILLES[r.produit ?? ""] ?? [],
        STATUTS[r.statut ?? ""] ?? "indisponible",
        douteuse ? "Adresse de départ à vérifier : identique à celle de plusieurs autres poseurs." : null,
      ],
    );
  }
  const { rows } = await db.query(
    "select statut, count(*)::int n from poseurs group by statut order by 2 desc",
  );
  console.log(rows);
  await db.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
