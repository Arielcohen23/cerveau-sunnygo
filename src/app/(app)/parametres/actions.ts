"use server";
import { revalidatePath } from "next/cache";
import { requete } from "@/lib/db";
import { emailTechnique, identifiantValide, motDePasseProvisoire, supabaseAdmin } from "@/lib/supabase/admin";
import { utilisateurCourant, type Role } from "@/lib/supabase/server";

export interface ResultatCompte {
  ok: boolean;
  message: string;
  identifiant?: string;
  motDePasse?: string;
}

const ROLES: Role[] = ["direction", "technique", "admin", "poseur"];

async function exigerDirection() {
  const moi = await utilisateurCourant();
  if (!moi || moi.role !== "direction") throw new Error("Action réservée à la direction.");
  return moi;
}

async function journal(qui: string, action: string, objetId: string, apres: unknown) {
  await requete("insert into journal (qui, action, objet_type, objet_id, apres) values ($1, $2, 'utilisateur', $3, $4)", [
    qui === "dev" ? null : qui,
    action,
    objetId,
    JSON.stringify(apres),
  ]);
}

export async function creerCompte(_: ResultatCompte | null, form: FormData): Promise<ResultatCompte> {
  try {
    const moi = await exigerDirection();
    const identifiant = String(form.get("identifiant") ?? "").trim().toLowerCase();
    const nom = String(form.get("nom") ?? "").trim();
    const email = String(form.get("email") ?? "").trim() || null;
    const role = String(form.get("role") ?? "") as Role;
    const poseurId = String(form.get("poseur_id") ?? "") || null;

    if (!identifiantValide(identifiant)) return { ok: false, message: "Identifiant : lettres minuscules, chiffres, point ou tiret (2 à 31 caractères)." };
    if (!nom) return { ok: false, message: "Indiquez le nom." };
    if (!ROLES.includes(role)) return { ok: false, message: "Rôle inconnu." };
    if (role === "poseur" && !poseurId) return { ok: false, message: "Choisissez la fiche poseur à rattacher." };

    const existe = await requete("select 1 from utilisateurs where identifiant = $1", [identifiant]);
    if (existe.length) return { ok: false, message: "Cet identifiant existe déjà." };

    const motDePasse = motDePasseProvisoire();
    const { data, error } = await supabaseAdmin().auth.admin.createUser({
      email: emailTechnique(identifiant),
      password: motDePasse,
      email_confirm: true,
    });
    if (error || !data.user) return { ok: false, message: `Création du compte refusée : ${error?.message ?? "erreur inconnue"}` };

    await requete(
      "insert into utilisateurs (auth_user_id, identifiant, nom, email, role, poseur_id) values ($1, $2, $3, $4, $5, $6)",
      [data.user.id, identifiant, nom, email, role, role === "poseur" ? poseurId : null],
    );
    await journal(moi.id, "creation_compte", identifiant, { nom, role });
    revalidatePath("/parametres");
    return { ok: true, message: "Compte créé.", identifiant, motDePasse };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

export async function reinitialiserMotDePasse(identifiant: string): Promise<ResultatCompte> {
  try {
    const moi = await exigerDirection();
    const [u] = await requete<{ auth_user_id: string }>("select auth_user_id from utilisateurs where identifiant = $1", [identifiant]);
    if (!u?.auth_user_id) return { ok: false, message: "Compte introuvable." };
    const motDePasse = motDePasseProvisoire();
    const { error } = await supabaseAdmin().auth.admin.updateUserById(u.auth_user_id, { password: motDePasse });
    if (error) return { ok: false, message: error.message };
    await journal(moi.id, "reinitialisation_mot_de_passe", identifiant, {});
    return { ok: true, message: "Nouveau mot de passe provisoire.", identifiant, motDePasse };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

export async function changerActivation(identifiant: string, actif: boolean): Promise<ResultatCompte> {
  try {
    const moi = await exigerDirection();
    if (identifiant === moi.identifiant) {
      return { ok: false, message: "Vous ne pouvez pas désactiver votre propre compte." };
    }
    const [u] = await requete<{ auth_user_id: string }>("select auth_user_id from utilisateurs where identifiant = $1", [identifiant]);
    if (!u?.auth_user_id) return { ok: false, message: "Compte introuvable." };
    // Un compte désactivé ne peut plus se connecter (bannissement côté Supabase), mais rien n'est supprimé.
    const { error } = await supabaseAdmin().auth.admin.updateUserById(u.auth_user_id, { ban_duration: actif ? "none" : "876000h" });
    if (error) return { ok: false, message: error.message };
    await requete("update utilisateurs set actif = $1 where identifiant = $2", [actif, identifiant]);
    await journal(moi.id, actif ? "reactivation_compte" : "desactivation_compte", identifiant, {});
    revalidatePath("/parametres");
    return { ok: true, message: actif ? "Compte réactivé." : "Compte désactivé." };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}
