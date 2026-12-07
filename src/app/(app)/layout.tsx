import { redirect } from "next/navigation";
import { Menu } from "@/components/Menu";
import { requete } from "@/lib/db";
import { utilisateurCourant } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function LayoutApp({ children }: { children: React.ReactNode }) {
  const moi = await utilisateurCourant();
  if (!moi) redirect("/connexion?erreur=compte");
  if (moi.role === "poseur") redirect("/connexion?espace=poseur");

  const [s] = await requete<{ fin: string | null }>(
    "select to_char(fin at time zone 'Europe/Paris', 'DD/MM à HH24:MI') fin from synchro_airtable where fin is not null and coalesce(erreurs,0) = 0 order by id desc limit 1",
  );
  return (
    <div className="coque">
      <Menu direction={moi.role === "direction"} synchro={s?.fin ? `Airtable synchronisé le ${s.fin}` : "Airtable pas encore synchronisé"} />
      <main className="contenu">{children}</main>
    </div>
  );
}
