/** Règles du planning (fonctions pures, testées). Rendements validés le 05/12/2026. */

export interface QuantitesDossier {
  famille: string | null;
  qte_aero: number | null;
  qte_destrat: number | null;
  qte_led: number | null;
  qte_produit_1: number | null;
  surface_m2: number | null;
}

/** Durée de pose en jours ouvrés pour une équipe, arrondie à la demi-journée supérieure. */
export function dureePose(d: QuantitesDossier): number {
  const n = (x: number | null) => x ?? 0;
  let jours: number;
  switch (d.famille) {
    case "AERO":
      jours = n(d.qte_aero) * 0.5 + n(d.qte_destrat) * 0.25;
      break;
    case "DESTRAT":
      jours = n(d.qte_destrat) * 0.25;
      break;
    case "LED":
      jours = n(d.qte_led) / 60;
      break;
    case "VENTILATEUR":
      jours = n(d.qte_produit_1) / 4.5;
      break;
    case "THERMITUBE":
      jours = n(d.surface_m2) / 3300;
      break;
    case "VMC":
      jours = 10; // 14 jours calendaires après livraison
      break;
    default:
      jours = 1;
  }
  return Math.max(0.5, Math.ceil(jours * 2) / 2);
}

export const DUREE_VT = 0.5;

/** Ajoute n jours ouvrés (lundi-vendredi) ; une durée de 1 jour finit le jour même. */
export function dateFin(debut: string, dureeJours: number): string {
  let restant = Math.max(1, Math.ceil(dureeJours)) - 1;
  const d = new Date(debut + "T12:00:00Z");
  while (restant > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const j = d.getUTCDay();
    if (j !== 0 && j !== 6) restant--;
  }
  return d.toISOString().slice(0, 10);
}

export function chevauche(a: { debut: string; fin: string }, b: { debut: string; fin: string }): boolean {
  return a.debut <= b.fin && b.debut <= a.fin;
}

/** Les commandes (destrats, matériel électrique, nacelle) se passent au plus tard 7 jours avant la pose. */
export function dateLimiteJ7(debutPose: string, delai = 7): string {
  const d = new Date(debutPose + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - delai);
  return d.toISOString().slice(0, 10);
}

export interface LigneBon {
  libelle: string;
  quantite: number;
  prix_unitaire: number;
}

/** Lignes du bon de commande d'après la grille tarifaire (Annexe 1) et les quantités du dossier. */
export function lignesBon(
  type: "vt" | "pose" | "sav",
  d: QuantitesDossier & { type_entreprise: string | null },
  tarif: (libelle: string) => number | null,
): LigneBon[] {
  const l: LigneBon[] = [];
  const ajouter = (libelle: string, quantite: number | null) => {
    const prix = tarif(libelle);
    if (prix !== null && quantite && quantite > 0) l.push({ libelle, quantite, prix_unitaire: prix });
  };
  if (type === "vt") {
    ajouter("Visite technique", 1);
    return l;
  }
  if (type === "sav") return l;
  switch (d.famille) {
    case "AERO":
      ajouter("Pose aérotherme", d.qte_aero);
      ajouter("Pose déstratificateur", d.qte_destrat);
      break;
    case "DESTRAT":
      ajouter("Pose déstratificateur", d.qte_destrat);
      break;
    case "LED":
      ajouter(d.type_entreprise === "Agri" ? "Pose LED agricole" : "Pose LED tertiaire", d.qte_led);
      break;
    case "VENTILATEUR":
      ajouter("Pose ventilateur 18,5 kW", d.qte_produit_1);
      break;
    case "THERMITUBE":
      ajouter("Pose Thermitube", d.surface_m2);
      break;
    case "VMC":
      ajouter("Pose VMC (gaines incluses)", d.surface_m2);
      break;
  }
  return l;
}
