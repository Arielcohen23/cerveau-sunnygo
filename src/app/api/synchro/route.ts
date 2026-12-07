import { NextResponse } from "next/server";
import { lireClientsDevisSignes } from "@/lib/airtable/client";
import { pool, transaction } from "@/lib/db";
import { synchroniserDossiers } from "@/lib/synchro";
import { recalculerAlertes } from "@/lib/cerveau";
import { geocoderDossiers } from "@/lib/geocodage";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Synchro Airtable → Cerveau, appelée par la tâche planifiée Vercel (en-tête Authorization: Bearer CRON_SECRET).
 * Lecture seule côté Airtable.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ erreur: "non autorisé" }, { status: 401 });
  }

  const { rows } = await pool().query<{ id: number }>(
    "insert into synchro_airtable (sens) values ('lecture') returning id",
  );
  const idSynchro = rows[0].id;
  try {
    const enregistrements = await lireClientsDevisSignes();
    const r = await transaction((db) => synchroniserDossiers(db, enregistrements));
    await pool().query("update synchro_airtable set fin = now(), lus = $1, erreurs = 0, detail = $2 where id = $3", [
      r.lus,
      `${r.actifs} dossiers au carnet, ${r.sortis} sortis`,
      idSynchro,
    ]);
    const geocodes = await transaction((db) => geocoderDossiers(db));
    const alertes = await recalculerAlertes();
    return NextResponse.json({ ...r, geocodes, alertes: alertes.length });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await pool().query("update synchro_airtable set fin = now(), erreurs = 1, detail = $1 where id = $2", [
      message.slice(0, 2000),
      idSynchro,
    ]);
    return NextResponse.json({ erreur: "échec de la synchro" }, { status: 500 });
  }
}
