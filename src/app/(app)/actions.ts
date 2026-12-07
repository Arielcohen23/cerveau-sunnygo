"use server";
import { revalidatePath } from "next/cache";
import { executerSynchro } from "@/lib/executerSynchro";
import { utilisateurCourant } from "@/lib/supabase/server";

export interface EtatAction {
  ok: boolean;
  message: string;
}

/** Bouton « Synchroniser maintenant » : réservé à la direction. */
export async function synchroniserMaintenant(): Promise<EtatAction> {
  const moi = await utilisateurCourant();
  if (!moi || moi.role !== "direction") return { ok: false, message: "Action réservée à la direction." };
  try {
    const b = await executerSynchro(moi.nom);
    revalidatePath("/", "layout");
    return {
      ok: true,
      message: `${b.lus} dossiers lus, ${b.actifs} à poser, ${b.geocodes} géolocalisés, ${b.alertes} alertes.`,
    };
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    return { ok: false, message: `La synchronisation a échoué : ${detail.slice(0, 200)}` };
  }
}
