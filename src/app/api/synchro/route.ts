import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { requete } from "@/lib/db";
import { executerSynchro } from "@/lib/executerSynchro";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function egal(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Synchro Airtable → Cerveau. Deux appelants autorisés :
 * - la tâche Vercel de 6 h (Authorization: Bearer CRON_SECRET) ;
 * - le planificateur Supabase toutes les 30 min (Authorization: Bearer <jeton interne stocké en base>).
 */
export async function GET(req: Request) {
  const entete = req.headers.get("authorization") ?? "";
  const cron = process.env.CRON_SECRET;
  let source: string | null = cron && egal(entete, `Bearer ${cron}`) ? "tâche Vercel" : null;
  if (!source) {
    const [j] = await requete<{ jeton: string | null }>("select valeur #>> '{}' jeton from parametres where cle = 'jeton_synchro'");
    if (j?.jeton && egal(entete, `Bearer ${j.jeton}`)) source = "planificateur 30 min";
  }
  if (!source) return NextResponse.json({ erreur: "non autorisé" }, { status: 401 });

  // Pas deux synchros en même temps.
  const enCours = await requete("select 1 from synchro_airtable where fin is null and debut > now() - interval '6 minutes'");
  if (enCours.length) return NextResponse.json({ ignore: "synchro déjà en cours" });

  try {
    return NextResponse.json(await executerSynchro(source));
  } catch {
    return NextResponse.json({ erreur: "échec de la synchro" }, { status: 500 });
  }
}
