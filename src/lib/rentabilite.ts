/** Coût de revient estimé d'un dossier (fonction pure, testée). */

export interface Couts {
  aero_achat_usd: number | null; aero_transport: number | null; aero_pose: number | null; aero_materiel_elec: number | null;
  destrat_achat: number | null; destrat_pose: number | null;
  vt: number | null; nacelle_chantier: number | null;
  led_achat: number | null; led_pose_agri: number | null; led_pose_tertiaire: number | null; led_nacelle_tertiaire: number | null;
  ventilateur_cout: number | null; ventilateur_pose: number | null;
  thermitube_achat_m2: number | null; thermitube_pose_m2: number | null;
  vmc_achat_m2: number | null; vmc_pose_m2: number | null; vmc_transport: number | null;
}

export interface DossierCout {
  famille: string | null;
  type_entreprise: string | null;
  qte_aero: number | null;
  qte_destrat: number | null;
  qte_led: number | null;
  qte_produit_1: number | null;
  surface_m2: number | null;
}

export interface Poste {
  libelle: string;
  montant: number | null; // null = coût inconnu
}

export function postesCout(d: DossierCout, c: Couts, tauxUsd: number): Poste[] {
  const n = (x: number | null) => x ?? 0;
  const p = (libelle: string, unitaire: number | null, q: number) => ({ libelle, montant: q === 0 ? 0 : unitaire === null ? null : Math.round(unitaire * q * 100) / 100 });
  switch (d.famille) {
    case "AERO":
    case "DESTRAT": {
      const out: Poste[] = [];
      if (d.famille === "AERO") {
        out.push(p("Achat aérothermes", c.aero_achat_usd === null ? null : c.aero_achat_usd * tauxUsd, n(d.qte_aero)));
        out.push(p("Transport Chine", c.aero_transport, n(d.qte_aero)));
        out.push(p("Pose aérothermes", c.aero_pose, n(d.qte_aero)));
        out.push(p("Matériel électrique", c.aero_materiel_elec, n(d.qte_aero)));
      }
      out.push(p("Achat destratificateurs", c.destrat_achat, n(d.qte_destrat)));
      out.push(p("Pose destratificateurs", c.destrat_pose, n(d.qte_destrat)));
      out.push(p("Visite technique", c.vt, 1));
      out.push(p("Nacelle", c.nacelle_chantier, 1));
      return out;
    }
    case "LED": {
      const tertiaire = d.type_entreprise !== "Agri";
      return [
        p("Achat LED", c.led_achat, n(d.qte_led)),
        p(tertiaire ? "Pose LED tertiaire" : "Pose LED agricole (nacelle incluse)", tertiaire ? c.led_pose_tertiaire : c.led_pose_agri, n(d.qte_led)),
        ...(tertiaire ? [p("Nacelle", c.led_nacelle_tertiaire, 1)] : []),
      ];
    }
    case "VENTILATEUR":
      return [p("Ventilateurs + variateurs", c.ventilateur_cout, n(d.qte_produit_1)), p("Pose ventilateurs", c.ventilateur_pose, n(d.qte_produit_1))];
    case "THERMITUBE":
      return [p("Thermitube", c.thermitube_achat_m2, n(d.surface_m2)), p("Pose Thermitube", c.thermitube_pose_m2, n(d.surface_m2))];
    case "VMC":
      return [p("Matériel VMC (Enerton)", c.vmc_achat_m2, n(d.surface_m2)), p("Pose VMC", c.vmc_pose_m2, n(d.surface_m2)), p("Transport Enerton", c.vmc_transport, 1)];
    default:
      return [];
  }
}

export function coutTotal(postes: Poste[]): { total: number; complet: boolean } {
  return {
    total: Math.round(postes.reduce((s, x) => s + (x.montant ?? 0), 0) * 100) / 100,
    complet: postes.every((x) => x.montant !== null),
  };
}
