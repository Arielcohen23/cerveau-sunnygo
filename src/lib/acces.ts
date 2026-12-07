import "server-only";
import { utilisateurCourant, type Role, type Utilisateur } from "./supabase/server";

/** Vérifie le rôle avant toute action d'écriture. */
export async function exiger(roles: Role[]): Promise<Utilisateur> {
  const moi = await utilisateurCourant();
  if (!moi || !roles.includes(moi.role)) throw new Error("Action non autorisée pour votre rôle.");
  return moi;
}

/** Identifiant à enregistrer dans le journal (null en développement local). */
export function idJournal(u: Utilisateur): string | null {
  return u.id === "dev" ? null : u.id;
}

export interface Retour {
  ok: boolean;
  message: string;
}

export function erreur(e: unknown): Retour {
  return { ok: false, message: e instanceof Error ? e.message : String(e) };
}
