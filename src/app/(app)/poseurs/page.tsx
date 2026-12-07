import Link from "next/link";
import { Formulaire } from "@/components/Formulaire";
import { Badge, Entete, Kpi, Puces } from "@/components/ui";
import { aujourdhuiParis } from "@/lib/cerveau";
import { requete } from "@/lib/db";
import { dossierComplet, LIBELLES_FAMILLES, LIBELLES_STATUTS_POSEUR, type Piece } from "@/lib/poseurs";
import { creerPoseur } from "./actions";
import { ChampsPoseur } from "./ChampsPoseur";

type Ligne = {
  id: string;
  entreprise: string;
  familles: string[] | null;
  departements: string[] | null;
  nb_equipes: number;
  statut: string;
  forme_juridique: string | null;
  adresse_depart: string | null;
  pieces: Piece[] | null;
  contrat: string | null;
  a_venir: number;
};

export default async function Poseurs({ searchParams }: { searchParams: Promise<{ statut?: string; famille?: string; nouveau?: string }> }) {
  const { statut, famille, nouveau } = await searchParams;
  const aujourdhui = aujourdhuiParis();
  const lignes = await requete<Ligne>(
    `select p.id::text, p.entreprise, p.familles, p.departements, coalesce(p.nb_equipes,1) nb_equipes, p.statut, p.forme_juridique, p.adresse_depart,
            (select json_agg(json_build_object('type', x.type, 'date_document', x.date_document, 'date_validite', x.date_validite, 'fichier', x.fichier))
               from pieces_poseurs x where x.poseur_id = p.id) pieces,
            (select c.statut from contrats c where c.poseur_id = p.id order by c.cree_le desc limit 1) contrat,
            (select count(*)::int from interventions i where i.poseur_id = p.id and i.statut in ('planifiee','demarree') and i.date_debut_prevue >= current_date) a_venir
     from poseurs p
     where ($1::text is null or p.statut = $1) and ($2::text is null or $2 = any(p.familles))
     order by case p.statut when 'actif' then 0 when 'recrutement' then 1 else 2 end, p.entreprise`,
    [statut ?? null, famille ?? null],
  );
  const [besoin] = await requete<{ deps: number; aero_actifs: number }>(
    `select (select count(distinct departement)::int from dossiers where actif and famille = 'AERO') deps,
            (select coalesce(sum(nb_equipes),0)::int from poseurs where statut = 'actif' and 'AERO' = any(familles)) aero_actifs`,
  );
  const lien = (cle: "statut" | "famille", v: string | null) => {
    const p = new URLSearchParams();
    const s = cle === "statut" ? v : statut;
    const f = cle === "famille" ? v : famille;
    if (s) p.set("statut", s);
    if (f) p.set("famille", f);
    return p.toString() ? `?${p}` : "/poseurs";
  };

  return (
    <>
      <Entete
        surTitre={`${lignes.length} fiches · importées d’Airtable puis gérées ici`}
        titre="Poseurs et sous-traitants"
        action={<Link className="bouton" href="?nouveau=1">Ajouter un poseur</Link>}
      />

      {nouveau && (
        <section className="carte" aria-labelledby="t-nouveau">
          <h2 id="t-nouveau" style={{ marginBottom: 14 }}>Nouveau poseur</h2>
          <Formulaire action={creerPoseur} bouton="Créer la fiche"><ChampsPoseur /></Formulaire>
        </section>
      )}

      <section className="grille-kpi">
        <Kpi libelle="Équipes aéro actives" valeur={besoin.aero_actifs} detail={`pour des chantiers dans ${besoin.deps} départements`} />
        <Kpi libelle="Actifs" valeur={lignes.filter((l) => l.statut === "actif").length} />
        <Kpi libelle="En recrutement" valeur={lignes.filter((l) => l.statut === "recrutement").length} />
        <Kpi
          libelle="Dossier administratif incomplet"
          valeur={lignes.filter((l) => l.statut === "actif" && !dossierComplet(l.forme_juridique, l.pieces ?? [], aujourdhui).complet).length}
          detail="poseurs actifs"
          couleur="var(--ambre)"
        />
      </section>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
        <Puces actif={statut ?? null} lien={(v) => lien("statut", v)} options={[{ valeur: null, libelle: "Tous" }, ...Object.entries(LIBELLES_STATUTS_POSEUR).map(([v, l]) => ({ valeur: v, libelle: l }))]} />
        <Puces actif={famille ?? null} lien={(v) => lien("famille", v)} options={[{ valeur: null, libelle: "Tous produits" }, ...Object.entries(LIBELLES_FAMILLES).map(([v, l]) => ({ valeur: v, libelle: l }))]} />
      </div>

      <section className="carte defile" style={{ padding: "8px 8px 4px" }} aria-label="Liste des poseurs">
        <table className="tableau" style={{ minWidth: 900 }}>
          <thead>
            <tr><th>Entreprise</th><th>Produits</th><th>Zone</th><th className="nombre">Équipes</th><th>Statut</th><th>Pièces</th><th>Contrat</th><th className="nombre">Chantiers à venir</th></tr>
          </thead>
          <tbody>
            {lignes.map((l) => {
              const d = dossierComplet(l.forme_juridique, l.pieces ?? [], aujourdhui);
              return (
                <tr key={l.id}>
                  <td><Link href={`/poseurs/${l.id}`} style={{ fontWeight: 700, textDecoration: "none" }}>{l.entreprise}</Link>
                    {!l.adresse_depart && <div className="note">adresse de départ manquante</div>}</td>
                  <td>{(l.familles ?? []).map((f) => LIBELLES_FAMILLES[f] ?? f).join(", ") || "—"}</td>
                  <td>{l.departements?.length ? l.departements.join(" · ") : "Toute la France"}</td>
                  <td className="nombre">{l.nb_equipes}</td>
                  <td><Badge type={l.statut === "actif" ? "ok" : l.statut === "recrutement" ? "haute" : "info"}>{LIBELLES_STATUTS_POSEUR[l.statut] ?? l.statut}</Badge></td>
                  <td>{d.complet ? <Badge type="ok">complet</Badge> : <Badge type="haute">{d.manquantes.length} à fournir</Badge>}</td>
                  <td>{l.contrat === "signe" ? <Badge type="ok">signé</Badge> : l.contrat ? <Badge type="moyenne">{l.contrat.replace("_", " ")}</Badge> : <span className="note">aucun</span>}</td>
                  <td className="nombre">{l.a_venir}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </>
  );
}
