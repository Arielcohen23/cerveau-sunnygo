/**
 * Applique les migrations SQL de supabase/migrations dans l'ordre, une seule fois chacune.
 * Usage : DATABASE_URL=postgres://... npm run db:migrate
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    // Build sans base (ex. aperçu) : rien à migrer.
    console.log("DATABASE_URL absent : migrations ignorées");
    return;
  }
  const db = new Client({ connectionString: url, ssl: url.includes("localhost") || url.includes("127.0.0.1") ? false : { rejectUnauthorized: false } });
  await db.connect();
  await db.query(
    "create table if not exists _migrations (nom text primary key, appliquee_le timestamptz not null default now())",
  );
  await db.query("alter table _migrations enable row level security");
  const dir = join(process.cwd(), "supabase", "migrations");
  const fichiers = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const { rows } = await db.query<{ nom: string }>("select nom from _migrations");
  const faites = new Set(rows.map((r) => r.nom));
  for (const f of fichiers) {
    if (faites.has(f)) continue;
    const sql = readFileSync(join(dir, f), "utf8");
    process.stdout.write(`→ ${f} … `);
    await db.query("begin");
    try {
      await db.query(sql);
      await db.query("insert into _migrations (nom) values ($1)", [f]);
      await db.query("commit");
      console.log("ok");
    } catch (e) {
      await db.query("rollback");
      throw e;
    }
  }
  await db.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
