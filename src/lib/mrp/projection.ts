/**
 * Moteur de projection de stock (type MRP), sans dépendance à la base : facile à tester.
 *
 * Règle validée : stock projeté = stock physique + réceptions prévues − consommations planifiées,
 * sans double réservation. Le reste du carnet (non planifié) est consommé au rythme des poseurs.
 */

export interface Reception {
  date: string; // AAAA-MM-JJ, date d'arrivée au dépôt
  quantite: number;
  libelle?: string;
}

export interface ConsommationPlanifiee {
  date: string; // date de pose
  quantite: number;
  libelle?: string;
}

export interface ParametresProjection {
  debut: string; // date de départ (AAAA-MM-JJ)
  stockPhysique: number;
  receptions: Reception[];
  consommationsPlanifiees: ConsommationPlanifiee[];
  /** Quantité totale restant à poser au carnet, planifiée comprise. */
  carnetRestant: number;
  /** Nombre d'équipes de pose disponibles pour cette famille. */
  poseurs: number;
  /** Jours de pose par unité (aéro 0,5 = 2 par jour). */
  joursParUnite: number;
  joursOuvresParSemaine?: number;
  semaines?: number;
  /** Délai total d'approvisionnement : fabrication + transport + douane (jours). */
  delaiApproJours: number;
  tailleLot?: number | null;
}

export interface Semaine {
  debut: string;
  stockDebut: number;
  receptions: number;
  consommation: number;
  stockFin: number;
  /** Pose empêchée faute de stock (en unités). */
  manque: number;
}

export interface Projection {
  semaines: Semaine[];
  /** Première date où le stock ne permet plus de poser alors qu'il reste du carnet. */
  dateRupture: string | null;
  /** Quantité manquante pour couvrir tout le carnet (après stock et réceptions prévues). */
  manqueTotal: number;
  /** Quantité à commander, arrondie au lot. */
  quantiteACommander: number;
  /** Date limite pour passer commande et recevoir avant la rupture. */
  dateLimiteCommande: string | null;
  /** Arrivée estimée si l'on commande aujourd'hui. */
  arriveeSiCommandeAujourdhui: string;
  /** Semaines nécessaires pour poser tout le carnet au rythme actuel (si le stock suit). */
  semainesPourFinir: number | null;
}

const JOUR = 86_400_000;

export function ajouterJours(d: string, n: number): string {
  const t = Date.parse(d + "T00:00:00Z") + Math.round(n) * JOUR;
  return new Date(t).toISOString().slice(0, 10);
}

/** Lundi de la semaine qui contient d. */
export function lundi(d: string): string {
  const jour = new Date(d + "T00:00:00Z").getUTCDay(); // 0 = dimanche
  return ajouterJours(d, jour === 0 ? -6 : 1 - jour);
}

function arrondi(n: number): number {
  return Math.round(n * 100) / 100;
}

export function projeter(p: ParametresProjection): Projection {
  const nbSemaines = p.semaines ?? 26;
  const joursOuvres = p.joursOuvresParSemaine ?? 5;
  const capaciteSemaine = p.joursParUnite > 0 ? (p.poseurs * joursOuvres) / p.joursParUnite : 0;
  const debutSemaine = lundi(p.debut);

  let stock = p.stockPhysique;
  let carnet = Math.max(0, p.carnetRestant);
  let dateRupture: string | null = null;
  let semainesPourFinir: number | null = null;
  const semaines: Semaine[] = [];

  for (let i = 0; i < nbSemaines; i++) {
    const deb = ajouterJours(debutSemaine, 7 * i);
    const fin = ajouterJours(deb, 7);
    // La première semaine absorbe aussi les dates passées (réception ou pose en retard).
    const dansSemaine = (d: string) => d < fin && (i === 0 || d >= deb);

    const recus = p.receptions.filter((r) => dansSemaine(r.date)).reduce((s, r) => s + r.quantite, 0);
    const planifie = p.consommationsPlanifiees.filter((c) => dansSemaine(c.date)).reduce((s, c) => s + c.quantite, 0);

    const stockDebut = stock;
    const disponible = stock + recus;
    // Les poses planifiées passent en premier, puis le reste du carnet au rythme des poseurs.
    const demandeSemaine = Math.min(carnet, Math.max(planifie, capaciteSemaine));
    const consommation = Math.min(demandeSemaine, Math.max(0, disponible));
    const manque = demandeSemaine - consommation;

    if (manque > 1e-9 && dateRupture === null) {
      // Rupture au prorata de la semaine (5 jours ouvrés).
      const part = demandeSemaine > 0 ? consommation / demandeSemaine : 0;
      dateRupture = ajouterJours(deb, Math.floor(part * joursOuvres));
    }

    stock = disponible - consommation;
    carnet -= consommation;
    if (carnet <= 1e-9 && semainesPourFinir === null) semainesPourFinir = i + 1;

    semaines.push({
      debut: deb,
      stockDebut: arrondi(stockDebut),
      receptions: arrondi(recus),
      consommation: arrondi(consommation),
      stockFin: arrondi(stock),
      manque: arrondi(manque),
    });
  }

  const receptionsTotales = p.receptions.reduce((s, r) => s + r.quantite, 0);
  const manqueTotal = Math.max(0, arrondi(p.carnetRestant - p.stockPhysique - receptionsTotales));
  const lot = p.tailleLot && p.tailleLot > 0 ? p.tailleLot : null;
  const quantiteACommander = manqueTotal === 0 ? 0 : lot ? Math.ceil(manqueTotal / lot) * lot : Math.ceil(manqueTotal);

  if (semainesPourFinir === null && capaciteSemaine > 0 && dateRupture === null) {
    semainesPourFinir = Math.ceil(p.carnetRestant / capaciteSemaine);
  }

  return {
    semaines,
    dateRupture,
    manqueTotal,
    quantiteACommander,
    dateLimiteCommande: dateRupture ? ajouterJours(dateRupture, -p.delaiApproJours) : null,
    arriveeSiCommandeAujourdhui: ajouterJours(p.debut, p.delaiApproJours),
    semainesPourFinir: capaciteSemaine > 0 ? Math.ceil(p.carnetRestant / capaciteSemaine) : null,
  };
}
