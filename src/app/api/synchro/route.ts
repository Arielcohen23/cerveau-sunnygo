import { NextResponse } from "next/server";
import { executerSynchro } from "@/lib/executerSynchro";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Synchro appelée par la tâche planifiée Vercel (en-tête Authorization: Bearer CRON_SECRET). */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ erreur: "non autorisé" }, { status: 401 });
  }
  try {
    return NextResponse.json(await executerSynchro("tâche planifiée"));
  } catch {
    return NextResponse.json({ erreur: "échec de la synchro" }, { status: 500 });
  }
}
