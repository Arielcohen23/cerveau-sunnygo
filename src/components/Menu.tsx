"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BoutonSynchro } from "./BoutonSynchro";

const ENTREES: { libelle: string; href: string; pret: boolean }[] = [
  { libelle: "Tableau de bord", href: "/", pret: true },
  { libelle: "Cerveau intelligent", href: "/cerveau", pret: false },
  { libelle: "Chantiers", href: "/chantiers", pret: true },
  { libelle: "Carte", href: "/carte", pret: false },
  { libelle: "Planning", href: "/planning", pret: false },
  { libelle: "Poseurs", href: "/poseurs", pret: false },
  { libelle: "Contrats", href: "/contrats", pret: false },
  { libelle: "Stocks", href: "/stocks", pret: true },
  { libelle: "Approvisionnements", href: "/approvisionnements", pret: false },
  { libelle: "Commandes fournisseurs", href: "/commandes", pret: false },
  { libelle: "Transport et logistique", href: "/logistique", pret: false },
  { libelle: "Trésorerie", href: "/tresorerie", pret: false },
  { libelle: "Rentabilité", href: "/rentabilite", pret: false },
  { libelle: "Alertes", href: "/alertes", pret: true },
  { libelle: "Tâches et actions", href: "/taches", pret: false },
  { libelle: "Paramètres", href: "/parametres", pret: false },
];

export function Menu({ synchro, direction }: { synchro: string; direction: boolean }) {
  const chemin = usePathname();
  return (
    <nav className="menu" aria-label="Menu principal">
      <div style={{ padding: "0 10px 6px" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-blanc.png" alt="SunnyGo" style={{ width: 180, height: "auto", display: "block" }} />
      </div>
      <div className="sous-titre">Cerveau opérationnel</div>
      {ENTREES.map((e) => {
        const actif = e.href === "/" ? chemin === "/" : chemin.startsWith(e.href);
        return (
          <Link
            key={e.href}
            href={e.pret ? e.href : "#"}
            className={[actif ? "actif" : "", e.pret ? "" : "bientot"].join(" ")}
            aria-current={actif ? "page" : undefined}
            aria-disabled={!e.pret || undefined}
            title={e.pret ? undefined : "Bientôt disponible"}
          >
            <span className="point" aria-hidden="true" />
            {e.libelle}
          </Link>
        );
      })}
      <div className="pied" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <span>{synchro}</span>
        {direction && <BoutonSynchro />}
      </div>
    </nav>
  );
}
