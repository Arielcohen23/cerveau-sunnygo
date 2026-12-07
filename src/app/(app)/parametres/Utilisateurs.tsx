"use client";
import { useActionState, useState, useTransition } from "react";
import { changerActivation, creerCompte, reinitialiserMotDePasse, type ResultatCompte } from "./actions";

export interface LigneUtilisateur {
  identifiant: string;
  nom: string;
  email: string | null;
  role: string;
  actif: boolean;
  poseur: string | null;
}

const LIBELLES_ROLES: Record<string, string> = {
  direction: "Direction",
  technique: "Technique",
  admin: "Admin",
  poseur: "Poseur",
};

const champ: React.CSSProperties = {
  height: 42, border: "1px solid #d3dbee", borderRadius: 10, padding: "0 12px", font: "inherit", fontSize: 15, width: "100%", background: "#fff",
};
const etiquette: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 6, fontWeight: 600, fontSize: 14, flex: "1 1 200px" };

function Identifiants({ r }: { r: ResultatCompte }) {
  if (!r.motDePasse) return null;
  return (
    <div className="encadre" role="status" style={{ marginTop: 12 }}>
      <strong>À transmettre à la personne :</strong> identifiant <code>{r.identifiant}</code>, mot de passe provisoire{" "}
      <code style={{ fontSize: 16 }}>{r.motDePasse}</code>
      <br />
      Ce mot de passe ne sera plus affiché après avoir quitté la page.
    </div>
  );
}

export function Utilisateurs({ lignes, poseurs, moi }: { lignes: LigneUtilisateur[]; poseurs: { id: string; entreprise: string }[]; moi: string }) {
  const [etat, envoyer, enCours] = useActionState(creerCompte, null);
  const [role, setRole] = useState("technique");
  const [resultat, setResultat] = useState<ResultatCompte | null>(null);
  const [occupe, demarrer] = useTransition();

  return (
    <>
      <section className="carte" aria-labelledby="t-nouveau">
        <h2 id="t-nouveau">Créer un compte</h2>
        <p className="note" style={{ margin: "4px 0 14px" }}>
          Un mot de passe provisoire est généré : transmettez-le à la personne.
        </p>
        <form action={envoyer} style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-end" }}>
          <label style={etiquette}>
            Identifiant
            <input name="identifiant" style={champ} placeholder="ex. benjamin" required autoComplete="off" />
          </label>
          <label style={etiquette}>
            Nom
            <input name="nom" style={champ} placeholder="ex. Benjamin Martin" required />
          </label>
          <label style={etiquette}>
            E-mail (briefings, facultatif)
            <input name="email" type="email" style={champ} placeholder="prenom@sunnygo.fr" />
          </label>
          <label style={etiquette}>
            Rôle
            <select name="role" style={champ} value={role} onChange={(e) => setRole(e.target.value)}>
              {Object.entries(LIBELLES_ROLES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          {role === "poseur" && (
            <label style={etiquette}>
              Fiche poseur
              <select name="poseur_id" style={champ} required defaultValue="">
                <option value="" disabled>Choisir…</option>
                {poseurs.map((p) => <option key={p.id} value={p.id}>{p.entreprise}</option>)}
              </select>
            </label>
          )}
          <button className="bouton" type="submit" disabled={enCours} style={{ flex: "none" }}>
            {enCours ? "Création…" : "Créer le compte"}
          </button>
        </form>
        {etat && !etat.ok && <p role="alert" style={{ color: "var(--rouge)", fontWeight: 600, marginBottom: 0 }}>{etat.message}</p>}
        {etat?.ok && <Identifiants r={etat} />}
      </section>

      <section className="carte defile" aria-labelledby="t-comptes" style={{ padding: "18px 8px 4px" }}>
        <h2 id="t-comptes" style={{ padding: "0 14px" }}>Comptes ({lignes.length})</h2>
        {resultat && (
          <div style={{ padding: "0 14px" }}>
            {resultat.ok ? <Identifiants r={resultat} /> : <p role="alert" style={{ color: "var(--rouge)", fontWeight: 600 }}>{resultat.message}</p>}
            {resultat.ok && !resultat.motDePasse && <p role="status" className="note">{resultat.message}</p>}
          </div>
        )}
        <table className="tableau" style={{ minWidth: 760, marginTop: 8 }}>
          <thead>
            <tr><th>Identifiant</th><th>Nom</th><th>Rôle</th><th>E-mail</th><th>État</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {lignes.map((u) => (
              <tr key={u.identifiant}>
                <td style={{ fontWeight: 700, color: "var(--bleu)" }}>{u.identifiant}</td>
                <td>{u.nom}{u.poseur && <div className="note">{u.poseur}</div>}</td>
                <td>{LIBELLES_ROLES[u.role] ?? u.role}</td>
                <td>{u.email ?? "—"}</td>
                <td><span className={`badge ${u.actif ? "ok" : "critique"}`}>{u.actif ? "actif" : "désactivé"}</span></td>
                <td style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button className="bouton secondaire" style={{ height: 32, fontSize: 12, padding: "0 10px" }} disabled={occupe}
                    onClick={() => demarrer(async () => setResultat(await reinitialiserMotDePasse(u.identifiant)))}>
                    Nouveau mot de passe
                  </button>
                  {u.identifiant !== moi && (
                    <button className="bouton secondaire" style={{ height: 32, fontSize: 12, padding: "0 10px" }} disabled={occupe}
                      onClick={() => demarrer(async () => setResultat(await changerActivation(u.identifiant, !u.actif)))}>
                      {u.actif ? "Désactiver" : "Réactiver"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
