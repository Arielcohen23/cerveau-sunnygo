"use client";
import { createBrowserClient } from "@supabase/ssr";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useState } from "react";
import { adresseDeConnexion } from "./actions";

/**
 * Connexion par identifiant + mot de passe (décision du 05/12/2026).
 * L'identifiant est converti en adresse technique pour Supabase : « andy » → andy@cerveau.sunnygo.fr.
 */
export default function Connexion() {
  return (
    <Suspense>
      <FormulaireConnexion />
    </Suspense>
  );
}

function FormulaireConnexion() {
  const params = useSearchParams();
  const router = useRouter();
  const [identifiant, setIdentifiant] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [erreur, setErreur] = useState<string | null>(
    params.get("erreur") === "compte"
      ? "Ce compte n’est pas encore activé dans le Cerveau, ou la session a expiré. Reconnectez-vous ; si le problème persiste, demandez à la direction."
      : null,
  );
  const [envoi, setEnvoi] = useState(false);

  async function seConnecter(e: React.FormEvent) {
    e.preventDefault();
    setEnvoi(true);
    setErreur(null);
    const sb = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
    const email = await adresseDeConnexion(identifiant);
    const { error } = await sb.auth.signInWithPassword({ email, password: motDePasse });
    setEnvoi(false);
    if (error) {
      setErreur("Identifiant ou mot de passe incorrect.");
      return;
    }
    router.replace("/");  // l’espace poseur redirige de lui-même
    router.refresh();
  }

  const champ: React.CSSProperties = {
    height: 46, border: "1px solid #d3dbee", borderRadius: 12, padding: "0 14px", font: "inherit", fontSize: 15, width: "100%",
  };

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "linear-gradient(135deg, var(--bleu-2), var(--bleu))", padding: 16 }}>
      <form onSubmit={seConnecter} className="carte" style={{ width: "100%", maxWidth: 400, display: "flex", flexDirection: "column", gap: 14 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-couleur.png" alt="SunnyGo" style={{ width: 170, height: "auto" }} />
        <h1 style={{ fontSize: 24 }}>Cerveau opérationnel</h1>
        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontWeight: 600 }}>
          Identifiant ou e-mail
          <input style={champ} value={identifiant} onChange={(e) => setIdentifiant(e.target.value)} autoComplete="username" required />
        </label>
        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontWeight: 600 }}>
          Mot de passe
          <input style={champ} type="password" value={motDePasse} onChange={(e) => setMotDePasse(e.target.value)} autoComplete="current-password" required />
        </label>
        {erreur && <p role="alert" style={{ margin: 0, color: "var(--rouge)", fontWeight: 600 }}>{erreur}</p>}
        <button className="bouton" type="submit" disabled={envoi} style={{ justifyContent: "center" }}>
          {envoi ? "Connexion…" : "Se connecter"}
        </button>
      </form>
    </main>
  );
}
