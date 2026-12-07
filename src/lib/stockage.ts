import "server-only";
import { supabaseAdmin } from "./supabase/admin";

/**
 * Stockage privé des documents (pièces poseurs, documents de fin de chantier, factures).
 * Le navigateur dépose le fichier directement dans Supabase grâce à une autorisation à usage unique,
 * puis le chemin est enregistré en base. Les fichiers ne sont lisibles que via un lien temporaire.
 */
export const BUCKET = "documents";
const TAILLE_MAX = 20 * 1024 * 1024;

let bucketVerifie = false;
async function assurerBucket() {
  if (bucketVerifie) return;
  const sb = supabaseAdmin();
  const { data } = await sb.storage.getBucket(BUCKET);
  if (!data) {
    const { error } = await sb.storage.createBucket(BUCKET, { public: false, fileSizeLimit: TAILLE_MAX });
    if (error && !/already exists/i.test(error.message)) throw new Error(`Stockage : ${error.message}`);
  }
  bucketVerifie = true;
}

function nettoyer(nom: string): string {
  return nom.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-80);
}

export async function autorisationDepot(dossier: string, nomFichier: string): Promise<{ chemin: string; jeton: string }> {
  await assurerBucket();
  const chemin = `${dossier}/${Date.now()}-${nettoyer(nomFichier)}`;
  const { data, error } = await supabaseAdmin().storage.from(BUCKET).createSignedUploadUrl(chemin);
  if (error || !data) throw new Error(`Stockage : ${error?.message ?? "autorisation refusée"}`);
  return { chemin, jeton: data.token };
}

export async function lienTemporaire(chemin: string): Promise<string> {
  const { data, error } = await supabaseAdmin().storage.from(BUCKET).createSignedUrl(chemin, 120);
  if (error || !data) throw new Error(`Stockage : ${error?.message ?? "fichier introuvable"}`);
  return data.signedUrl;
}
