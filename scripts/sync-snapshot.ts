/**
 * Charge une copie locale de la table Client (export JSON) dans la base, pour développer et tester
 * sans token Airtable. En production, la synchro passe par /api/synchro (API Airtable).
 * Usage : DATABASE_URL=... npm run sync:snapshot -- data/snapshot_clients.json
 */
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { synchroniserDossiers } from "../src/lib/synchro";

async function main() {
  const fichier = process.argv[2] ?? "data/snapshot_clients.json";
  const brut = JSON.parse(readFileSync(fichier, "utf8")) as {
    records: { id: string; cellValuesByFieldId?: Record<string, unknown>; fields?: Record<string, unknown> }[];
  };
  const enregistrements = brut.records.map((r) => ({ id: r.id, fields: r.cellValuesByFieldId ?? r.fields ?? {} }));

  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const { rows } = await db.query<{ id: number }>(
    "insert into synchro_airtable (sens, detail) values ('lecture', $1) returning id",
    [`copie locale ${fichier}`],
  );
  await db.query("begin");
  const r = await synchroniserDossiers(db, enregistrements);
  await db.query("commit");
  await db.query("update synchro_airtable set fin = now(), lus = $1, erreurs = 0 where id = $2", [r.lus, rows[0].id]);
  console.log(r);
  await db.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
