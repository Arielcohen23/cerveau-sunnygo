import { describe, expect, it } from "vitest";
import { projeter } from "../mrp/projection";
import { alertesJ7, alertesStock } from "./regles";

const projectionAero = projeter({
  debut: "2026-12-07", stockPhysique: 50, receptions: [{ date: "2027-01-18", quantite: 120 }],
  consommationsPlanifiees: [], carnetRestant: 793, poseurs: 2, joursParUnite: 0.5,
  delaiApproJours: 64, tailleLot: 240, semaines: 26,
});

describe("alertes de stock", () => {
  const a = alertesStock({
    famille: "AERO", libelle: "Aérothermes", responsable: "Ariel", aujourdhui: "2026-12-07",
    projection: projectionAero, primeParUnite: 1800, delaiApproJours: 64, surCommande: false,
  });

  it("lève une rupture critique et une commande en retard", () => {
    expect(a.map((x) => x.code_regle)).toEqual(["RUPTURE_PREVUE", "COMMANDE_A_LANCER"]);
    expect(a[0].criticite).toBe("critique");
    expect(a[0].probleme).toContain("23/12/2026");
    expect(a[1].probleme).toContain("en retard");
    expect(a[1].solution).toContain("validation humaine");
  });

  it("chiffre l'impact financier de la rupture", () => {
    expect(a[0].impact_financier).toBeGreaterThan(0);
  });

  it("utilise une clé stable (pas de doublon d'un jour à l'autre)", () => {
    expect(a[0].cle).toBe("RUPTURE_PREVUE:AERO");
  });

  it("ne lève rien pour une famille commandée au besoin", () => {
    expect(alertesStock({
      famille: "DESTRAT", libelle: "Destratificateurs", responsable: "Sofiane", aujourdhui: "2026-12-07",
      projection: projectionAero, primeParUnite: null, delaiApproJours: 7, surCommande: true,
    })).toEqual([]);
  });
});

describe("contrôles J-7", () => {
  const base = {
    id: "i1", libelle: "SARL API", datePose: "2026-12-08", besoinDestrats: true, destratsCommandes: false,
    besoinNacelle: true, nacelleReservee: false, besoinMaterielElec: true, materielElecCommande: false, poseurAffecte: true,
  };

  it("alerte en critique à la veille de la pose", () => {
    const a = alertesJ7(base, "2026-12-07");
    expect(a).toHaveLength(1);
    expect(a[0].criticite).toBe("critique");
    expect(a[0].cause).toBe("destratificateurs non commandés, matériel électrique non commandé, nacelle non réservée");
  });

  it("ne dit rien quand tout est prêt", () => {
    expect(alertesJ7({ ...base, destratsCommandes: true, nacelleReservee: true, materielElecCommande: true }, "2026-12-07")).toEqual([]);
  });

  it("ne dit rien trop longtemps à l'avance", () => {
    expect(alertesJ7({ ...base, datePose: "2027-02-15" }, "2026-12-07")).toEqual([]);
  });
});
