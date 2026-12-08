import "server-only";
import { cache } from "react";
import { requete, transaction } from "./db";
import { projeter, type Projection } from "./mrp/projection";
import { alertesJ7, alertesStock, type Alerte } from "./alertes/regles";

/** Familles suivies en stock (les destrats et la VMC sont commandés chantier par chantier). */
const FAMILLES_STOCK = ["AERO", "LED", "THERMITUBE", "VENTILATEUR"] as const;

/** Thermitube : surface de serre (m²) → rouleaux de 100 m (m linéaires = surface / 1,21). */
export const M2_PAR_ROULEAU = 121;

export interface EtatFamille {
  famille: string;
  libelle: string;
  unite: string;
  responsable: string | null;
  stockPhysique: number;
  enTransit: number;
  carnet: number;
  dossiers: number;
  primeHt: number;
  equipes: number;
  delaiApproJours: number;
  tailleLot: number | null;
  projection: Projection;
}

export function aujourdhuiParis(): string {
  return new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date());
}

/** Même calcul partagé par toute la page (tableau de bord + analyses) ; recalculé à chaque nouvel affichage. */
export const etatDesStocks = cache(etatDesStocksBrut);

async function etatDesStocksBrut(aujourdhui = aujourdhuiParis(), simulation?: { equipes?: Record<string, number> }): Promise<EtatFamille[]> {
  const familles = await requete<{ code: string; libelle: string; jours_par_unite: string | null; responsable_commande: string | null }>(
    "select code, libelle, jours_par_unite, responsable_commande from familles where code = any($1)",
    [FAMILLES_STOCK],
  );
  const stock = await requete<{ famille: string; q: string }>(
    `select a.famille, coalesce(sum(m.quantite),0) q from references_articles a
     left join mouvements_stock m on m.article_id = a.id group by a.famille`,
  );
  const receptions = await requete<{ famille: string; date: string; q: string; numero: string }>(
    `select a.famille, to_char(coalesce(c.date_livraison_depot, c.date_arrivee_prevue), 'YYYY-MM-DD') date,
            l.quantite q, c.numero
     from lignes_commande l join commandes c on c.id = l.commande_id join references_articles a on a.id = l.article_id
     where c.date_arrivee_reelle is null and c.statut <> 'annulee'`,
  );
  const articles = await requete<{ famille: string; delai: number; lot: number | null }>(
    `select famille, max(coalesce(delai_fabrication_j,0)+coalesce(delai_transport_j,0)+coalesce(delai_douane_j,0))::int delai,
            max(taille_lot) lot from references_articles where actif group by famille`,
  );
  const carnet = await requete<{ famille: string; dossiers: number; aero: string; led: string; vent: string; m2: string; prime: string }>(
    `select famille, count(*)::int dossiers, coalesce(sum(qte_aero),0) aero, coalesce(sum(qte_led),0) led,
            coalesce(sum(qte_produit_1),0) vent, coalesce(sum(surface_m2),0) m2, coalesce(sum(montant_prime_ht),0) prime
     from dossiers where actif group by famille`,
  );
  const equipes = await requete<{ famille: string; n: number }>(
    `select f famille, sum(nb_equipes)::int n from poseurs, unnest(familles) f where statut in ('actif','disponible','occupe') group by f`,
  );

  return familles.map((f) => {
    const c = carnet.find((x) => x.famille === f.code);
    const quantiteCarnet =
      f.code === "AERO" ? Number(c?.aero ?? 0)
      : f.code === "LED" ? Number(c?.led ?? 0)
      : f.code === "VENTILATEUR" ? Number(c?.vent ?? 0)
      : Math.ceil(Number(c?.m2 ?? 0) / M2_PAR_ROULEAU);
    const joursParUnite =
      f.code === "THERMITUBE" ? Number(f.jours_par_unite ?? 0) * M2_PAR_ROULEAU : Number(f.jours_par_unite ?? 0);
    const rec = receptions.filter((r) => r.famille === f.code && r.date).map((r) => ({ date: r.date, quantite: Number(r.q), libelle: r.numero }));
    const art = articles.find((a) => a.famille === f.code);
    const stockPhysique = Number(stock.find((s) => s.famille === f.code)?.q ?? 0);
    const nbEquipes = simulation?.equipes?.[f.code] ?? equipes.find((e) => e.famille === f.code)?.n ?? 0;

    const projection = projeter({
      debut: aujourdhui,
      stockPhysique,
      receptions: rec,
      consommationsPlanifiees: [],
      carnetRestant: quantiteCarnet,
      poseurs: nbEquipes,
      joursParUnite,
      delaiApproJours: art?.delai ?? 0,
      tailleLot: art?.lot ?? null,
      semaines: 26,
    });

    return {
      famille: f.code,
      libelle: f.libelle,
      unite: f.code === "THERMITUBE" ? "rouleaux" : "unités",
      responsable: f.responsable_commande,
      stockPhysique,
      enTransit: rec.reduce((s, r) => s + r.quantite, 0),
      carnet: quantiteCarnet,
      dossiers: c?.dossiers ?? 0,
      primeHt: Number(c?.prime ?? 0),
      equipes: nbEquipes,
      delaiApproJours: art?.delai ?? 0,
      tailleLot: art?.lot ?? null,
      projection,
    };
  });
}

/**
 * Recalcule les alertes de stock et les enregistre sans doublon.
 * Une alerte qui n'est plus produite passe « résolue » ; une alerte ignorée par un humain le reste.
 */
export async function recalculerAlertes(aujourdhui = aujourdhuiParis()): Promise<Alerte[]> {
  const etats = await etatDesStocks(aujourdhui);
  const alertes = etats.flatMap((e) =>
    alertesStock({
      famille: e.famille,
      libelle: e.libelle,
      responsable: e.responsable,
      aujourdhui,
      projection: e.projection,
      primeParUnite: e.carnet > 0 && e.primeHt > 0 ? e.primeHt / e.carnet : null,
      delaiApproJours: e.delaiApproJours,
      surCommande: false,
      unite: e.unite,
      equipes: e.equipes,
    }),
  );

  // Contrôles J-7 des poses planifiées dans les 15 prochains jours
  const poses = await requete<{ id: string; client: string | null; debut: string; famille: string | null; qte_destrat: number | null;
    destrats_commandes: boolean; materiel_elec_commande: boolean; nacelle_reservee: boolean; nacelle_necessaire: boolean; poseur: boolean }>(
    `select i.id::text, d.nom_entreprise client, to_char(i.date_debut_prevue,'YYYY-MM-DD') debut, d.famille, d.qte_destrat::float,
            i.destrats_commandes, i.materiel_elec_commande, i.nacelle_reservee, coalesce(i.nacelle_necessaire,true) nacelle_necessaire,
            i.poseur_id is not null poseur
     from interventions i left join dossiers d on d.airtable_id = i.dossier_airtable_id
     where i.type = 'pose' and i.statut = 'planifiee' and i.date_debut_prevue between $1::date and $1::date + 15`,
    [aujourdhui],
  );
  for (const p of poses) {
    alertes.push(...alertesJ7({
      id: p.id, libelle: p.client ?? "Chantier", datePose: p.debut,
      besoinDestrats: ["AERO", "DESTRAT"].includes(p.famille ?? "") && (p.qte_destrat ?? 0) > 0, destratsCommandes: p.destrats_commandes,
      besoinNacelle: p.nacelle_necessaire, nacelleReservee: p.nacelle_reservee,
      besoinMaterielElec: p.famille === "AERO", materielElecCommande: p.materiel_elec_commande, poseurAffecte: p.poseur,
    }, aujourdhui));
  }

  await transaction(async (db) => {
    for (const a of alertes) {
      await db.query(
        `insert into alertes (code_regle, cle, probleme, cause, criticite, date_limite, impact_operationnel,
           impact_financier, solution, responsable, objet_type, objet_id)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         on conflict (cle) do update set probleme = excluded.probleme, cause = excluded.cause,
           criticite = excluded.criticite, date_limite = excluded.date_limite,
           impact_operationnel = excluded.impact_operationnel, impact_financier = excluded.impact_financier,
           solution = excluded.solution, responsable = excluded.responsable,
           statut = case when alertes.statut = 'ignoree' then 'ignoree' else 'ouverte' end,
           traitee_le = case when alertes.statut = 'ignoree' then alertes.traitee_le else null end`,
        [a.code_regle, a.cle, a.probleme, a.cause, a.criticite, a.date_limite, a.impact_operationnel,
         a.impact_financier, a.solution, a.responsable, a.objet_type, a.objet_id],
      );
    }
    await db.query(
      `update alertes set statut = 'resolue', traitee_le = now()
       where statut = 'ouverte' and code_regle in ('RUPTURE_PREVUE','COMMANDE_A_LANCER','AUCUNE_EQUIPE','J7_PREREQUIS') and not (cle = any($1))`,
      [alertes.map((a) => a.cle)],
    );
  });
  return alertes;
}
