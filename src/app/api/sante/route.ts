import { NextResponse } from "next/server";
import { pool } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Diagnostic de mise en ligne : indique si chaque réglage est présent et si la base répond.
 * Ne renvoie jamais de valeur secrète, seulement des codes d'erreur.
 */
export async function GET() {
  const reglages = {
    DATABASE_URL: !!process.env.DATABASE_URL,
    NEXT_PUBLIC_SUPABASE_URL: !!process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: !!process.env.SUPABASE_SERVICE_ROLE_KEY,
    AIRTABLE_TOKEN: !!process.env.AIRTABLE_TOKEN,
    CRON_SECRET: !!process.env.CRON_SECRET,
  };
  let base: Record<string, unknown>;
  try {
    const { rows } = await pool().query<{ dossiers: number; poseurs: number; utilisateurs: number; migrations: number }>(
      `select (select count(*)::int from dossiers) dossiers, (select count(*)::int from poseurs) poseurs,
              (select count(*)::int from utilisateurs) utilisateurs, (select count(*)::int from _migrations) migrations`,
    );
    const synchros = await pool().query(
      `select to_char(debut at time zone 'Europe/Paris','DD/MM HH24:MI:SS') debut,
              to_char(fin at time zone 'Europe/Paris','HH24:MI:SS') fin, lus, erreurs
       from synchro_airtable order by id desc limit 3`,
    );
    let planificateur: unknown = "absent";
    try {
      const j = await pool().query(
        `select j.schedule, j.active,
                (select to_char(max(r.start_time) at time zone 'Europe/Paris','DD/MM HH24:MI') from cron.job_run_details r where r.jobid = j.jobid) dernier
         from cron.job j where j.jobname = 'cerveau-synchro'`,
      );
      planificateur = j.rows[0] ?? "absent";
    } catch {
      planificateur = "pg_cron indisponible";
    }
    base = { ok: true, ...rows[0], synchros: synchros.rows, planificateur };
  } catch (e) {
    const err = e as { code?: string; message?: string };
    const url = process.env.DATABASE_URL ?? "";
    let hote = "";
    let port = "";
    try {
      const u = new URL(url);
      hote = u.hostname.replace(/^[^.]+/, "…");
      port = u.port;
    } catch {
      hote = "adresse illisible";
    }
    base = { ok: false, code: err.code ?? null, type: (err.message ?? "").split(":")[0].slice(0, 80), hote, port };
  }
  return NextResponse.json({ reglages, base });
}
