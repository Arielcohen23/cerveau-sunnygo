import { describe, expect, it } from "vitest";
import { ajouterJours, lundi, projeter } from "./projection";

describe("dates", () => {
  it("trouve le lundi de la semaine", () => {
    expect(lundi("2026-12-07")).toBe("2026-12-07"); // lundi
    expect(lundi("2026-12-06")).toBe("2026-11-30"); // dimanche
    expect(lundi("2026-12-10")).toBe("2026-12-07");
  });
  it("ajoute des jours", () => {
    expect(ajouterJours("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("projection aérothermes (cas réel du 07/12/2026)", () => {
  // 50 Thaleos en stock, 120 électriques au dépôt le 18/01, carnet 793, 2 poseurs à 2 aéros/jour.
  const p = projeter({
    debut: "2026-12-07",
    stockPhysique: 50,
    receptions: [{ date: "2027-01-18", quantite: 120 }],
    consommationsPlanifiees: [],
    carnetRestant: 793,
    poseurs: 2,
    joursParUnite: 0.5,
    delaiApproJours: 64, // 30 fabrication + 30 train + 4 douane
    tailleLot: 240,
    semaines: 10,
  });

  it("consomme 20 aéros par semaine", () => {
    expect(p.semaines[0].consommation).toBe(20);
    expect(p.semaines[1].stockFin).toBe(10);
  });

  it("détecte la rupture dans la 3e semaine", () => {
    // 10 en stock pour une demande de 20 : moitié de semaine → mercredi 23/12
    expect(p.dateRupture).toBe("2026-12-23");
    expect(p.semaines[2].manque).toBe(10);
  });

  it("calcule le manque et la quantité à commander en lots de 240", () => {
    expect(p.manqueTotal).toBe(623);
    expect(p.quantiteACommander).toBe(720);
  });

  it("donne une date limite de commande déjà dépassée", () => {
    expect(p.dateLimiteCommande).toBe("2026-10-20");
    expect(p.arriveeSiCommandeAujourdhui).toBe("2027-02-09");
  });

  it("reprend la pose à la réception", () => {
    const s = p.semaines.find((x) => x.debut === "2027-01-18")!;
    expect(s.receptions).toBe(120);
    expect(s.consommation).toBe(20);
    expect(s.stockFin).toBe(100);
  });

  it("estime la durée pour finir le carnet", () => {
    expect(p.semainesPourFinir).toBe(40); // 793 / 20
  });
});

describe("cas limites", () => {
  it("pas de rupture si le stock couvre le carnet", () => {
    const p = projeter({
      debut: "2026-12-07", stockPhysique: 500, receptions: [], consommationsPlanifiees: [],
      carnetRestant: 100, poseurs: 1, joursParUnite: 0.25, delaiApproJours: 7, semaines: 8,
    });
    expect(p.dateRupture).toBeNull();
    expect(p.quantiteACommander).toBe(0);
    expect(p.semaines.at(-1)!.stockFin).toBe(400);
  });

  it("les poses planifiées priment sur le rythme des poseurs", () => {
    const p = projeter({
      debut: "2026-12-07", stockPhysique: 100, receptions: [],
      consommationsPlanifiees: [{ date: "2026-12-08", quantite: 60 }],
      carnetRestant: 100, poseurs: 1, joursParUnite: 0.5, delaiApproJours: 7, semaines: 3,
    });
    expect(p.semaines[0].consommation).toBe(60);
  });

  it("sans poseur, rien n'est consommé", () => {
    const p = projeter({
      debut: "2026-12-07", stockPhysique: 10, receptions: [], consommationsPlanifiees: [],
      carnetRestant: 100, poseurs: 0, joursParUnite: 0.5, delaiApproJours: 7, semaines: 3,
    });
    expect(p.semaines.every((s) => s.consommation === 0)).toBe(true);
    expect(p.semainesPourFinir).toBeNull();
  });
});
