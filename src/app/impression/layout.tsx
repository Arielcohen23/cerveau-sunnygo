import { redirect } from "next/navigation";
import { utilisateurCourant } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Pages à imprimer (ou enregistrer en PDF) : sans menu, réservées à l'équipe SunnyGo. */
export default async function LayoutImpression({ children }: { children: React.ReactNode }) {
  const moi = await utilisateurCourant();
  if (!moi || moi.role === "poseur") redirect("/connexion");
  return (
    <div style={{ background: "#fff", minHeight: "100vh" }}>
      <style>{`@media print { .non-imprime { display: none !important } @page { margin: 16mm } }
        .doc { max-width: 820px; margin: 0 auto; padding: 32px 24px; color: #1b2436; font-size: 13.5px; line-height: 1.5 }
        .doc h1 { font-size: 24px } .doc h2 { font-size: 16px; margin: 22px 0 8px; padding-bottom: 6px; border-bottom: 2px solid var(--jaune) }
        .doc table { width: 100%; border-collapse: collapse; margin: 6px 0 }
        .doc th { background: var(--bleu); color: #fff; text-align: left; padding: 7px 10px; font-size: 12.5px }
        .doc td { border-bottom: 1px solid var(--ligne); padding: 7px 10px; vertical-align: top }`}</style>
      {children}
    </div>
  );
}
