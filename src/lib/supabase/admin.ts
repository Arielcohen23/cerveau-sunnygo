import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Client Supabase avec la clé secrète (SUPABASE_SERVICE_ROLE_KEY), côté serveur uniquement.
 * Sert exclusivement à gérer les comptes de connexion depuis Paramètres > Utilisateurs.
 */
export function supabaseAdmin() {
  const cle = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!cle) throw new Error("SUPABASE_SERVICE_ROLE_KEY manquant dans Vercel");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, cle, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/** « andy » → « andy@cerveau.sunnygo.fr » (adresse technique, ne reçoit aucun mail). */
export function emailTechnique(identifiant: string): string {
  return `${identifiant}@cerveau.sunnygo.fr`;
}

export function identifiantValide(identifiant: string): boolean {
  return /^[a-z0-9][a-z0-9._-]{1,30}$/.test(identifiant);
}

/** Mot de passe provisoire lisible : 3 groupes de 4 caractères sans caractères ambigus. */
export function motDePasseProvisoire(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const octets = crypto.getRandomValues(new Uint8Array(12));
  const c = Array.from(octets, (o) => alphabet[o % alphabet.length]).join("");
  return `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8, 12)}`;
}
