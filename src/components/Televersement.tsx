"use client";
import { createBrowserClient } from "@supabase/ssr";
import { useRef, useState } from "react";

/**
 * Dépôt d'un fichier : l'action serveur `preparer` fournit une autorisation à usage unique,
 * le fichier part directement vers le stockage privé, puis `enregistrer` mémorise le chemin.
 */
export function Televersement({
  preparer,
  enregistrer,
  libelle = "Déposer un fichier",
  accept = "application/pdf,image/*",
}: {
  preparer: (nom: string) => Promise<{ chemin: string; jeton: string } | { erreur: string }>;
  enregistrer: (chemin: string) => Promise<{ ok: boolean; message: string }>;
  libelle?: string;
  accept?: string;
}) {
  const champ = useRef<HTMLInputElement>(null);
  const [etat, setEtat] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  async function envoyer(f: File) {
    if (f.size > 20 * 1024 * 1024) return setEtat("Fichier trop lourd (20 Mo maximum).");
    setEnCours(true);
    setEtat(null);
    try {
      const p = await preparer(f.name);
      if ("erreur" in p) throw new Error(p.erreur);
      const sb = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
      const { error } = await sb.storage.from("documents").uploadToSignedUrl(p.chemin, p.jeton, f, { contentType: f.type });
      if (error) throw new Error(error.message);
      const r = await enregistrer(p.chemin);
      setEtat(r.ok ? "Fichier enregistré." : r.message);
    } catch (e) {
      setEtat(`Échec du dépôt : ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setEnCours(false);
      if (champ.current) champ.current.value = "";
    }
  }

  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 4 }}>
      <label className="bouton secondaire" style={{ height: 32, fontSize: 12, padding: "0 10px", cursor: enCours ? "wait" : "pointer" }}>
        {enCours ? "Envoi…" : libelle}
        <input ref={champ} type="file" accept={accept} hidden disabled={enCours} onChange={(e) => e.target.files?.[0] && envoyer(e.target.files[0])} />
      </label>
      {etat && <span role="status" style={{ fontSize: 12, fontWeight: 600 }}>{etat}</span>}
    </span>
  );
}

/** Ouvre un document stocké via un lien temporaire. */
export function LienDocument({ ouvrir, libelle = "Voir" }: { ouvrir: () => Promise<string | null>; libelle?: string }) {
  const [enCours, setEnCours] = useState(false);
  return (
    <button
      type="button"
      className="bouton secondaire"
      style={{ height: 32, fontSize: 12, padding: "0 10px" }}
      disabled={enCours}
      onClick={async () => {
        setEnCours(true);
        const url = await ouvrir();
        setEnCours(false);
        if (url) window.open(url, "_blank", "noopener");
      }}
    >
      {libelle}
    </button>
  );
}
