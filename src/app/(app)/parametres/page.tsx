import { requete } from "@/lib/db";
import { utilisateurCourant } from "@/lib/supabase/server";
import { Utilisateurs, type LigneUtilisateur } from "./Utilisateurs";

export default async function Parametres() {
  const moi = await utilisateurCourant();
  if (moi?.role !== "direction") {
    return (
      <header className="entete">
        <h1>Paramètres</h1>
        <p>Cette page est réservée à la direction.</p>
      </header>
    );
  }
  const [lignes, poseurs] = await Promise.all([
    requete<LigneUtilisateur & Record<string, unknown>>(
      `select u.identifiant, u.nom, u.email, u.role::text role, u.actif, p.entreprise poseur
       from utilisateurs u left join poseurs p on p.id = u.poseur_id
       order by u.actif desc, case u.role when 'direction' then 0 when 'technique' then 1 when 'admin' then 2 else 3 end, u.nom`,
    ),
    requete<{ id: string; entreprise: string }>(
      "select id::text, entreprise from poseurs where statut <> 'indisponible' order by entreprise",
    ),
  ]);

  return (
    <>
      <header className="entete">
        <div className="sur-titre">Comptes de connexion · rôles · accès</div>
        <h1>Paramètres</h1>
      </header>
      <Utilisateurs lignes={lignes} poseurs={poseurs} moi={moi.identifiant} />
    </>
  );
}
