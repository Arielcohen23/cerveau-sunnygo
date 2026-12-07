"use server";
import { requete } from "@/lib/db";

/**
 * Identifiant → adresse de connexion Supabase.
 * Un compte peut avoir été créé avec une vraie adresse (ex. hello@sunnygo.fr) ou avec l'adresse technique
 * identifiant@cerveau.sunnygo.fr : on cherche celle réellement enregistrée.
 */
export async function adresseDeConnexion(saisie: string): Promise<string> {
  const s = saisie.trim().toLowerCase();
  if (s.includes("@")) return s;
  try {
    const [r] = await requete<{ email: string }>(
      `select a.email from utilisateurs u join auth.users a on a.id = u.auth_user_id where u.identifiant = $1 and u.actif`,
      [s],
    );
    if (r?.email) return r.email;
  } catch {
    // Base locale sans schéma auth : adresse technique par défaut.
  }
  return `${s}@cerveau.sunnygo.fr`;
}
