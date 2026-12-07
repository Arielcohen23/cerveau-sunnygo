import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { requete } from "../db";

/** Client Supabase côté serveur, uniquement pour l'authentification (session par cookie). */
export async function supabaseServeur() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (liste) => {
        try {
          for (const { name, value, options } of liste) store.set(name, value, options);
        } catch {
          // Appel depuis un composant serveur : le middleware rafraîchit la session.
        }
      },
    },
  });
}

export type Role = "direction" | "technique" | "admin" | "poseur";

export interface Utilisateur {
  id: string;
  identifiant: string;
  nom: string;
  role: Role;
  poseur_id: string | null;
}

/** Mode développement local sans Supabase : jamais actif en production. */
export function authDesactivee(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.AUTH_DESACTIVEE === "1";
}

/** Utilisateur connecté, ou null. */
export async function utilisateurCourant(): Promise<Utilisateur | null> {
  if (authDesactivee()) return { id: "dev", identifiant: "andy", nom: "Andy (local)", role: "direction", poseur_id: null };
  const sb = await supabaseServeur();
  const { data } = await sb.auth.getUser();
  if (!data.user) return null;
  const rows = await requete<Utilisateur>(
    "select id, identifiant, nom, role, poseur_id::text from utilisateurs where auth_user_id = $1 and actif",
    [data.user.id],
  );
  return rows[0] ?? null;
}
