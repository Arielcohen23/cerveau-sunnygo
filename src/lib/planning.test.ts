import { describe, expect, it } from "vitest";
import { chevauche, dateFin, dateLimiteJ7, dureePose, lignesBon } from "./planning";

const vide = { famille: null, qte_aero: null, qte_destrat: null, qte_led: null, qte_produit_1: null, surface_m2: null };

describe("durées de pose", () => {
  it("aéro + destrat : 6 aéros et 4 destrats = 4 jours", () => {
    expect(dureePose({ ...vide, famille: "AERO", qte_aero: 6, qte_destrat: 4 })).toBe(4);
  });
  it("LED : 207 LED = 3,5 jours", () => {
    expect(dureePose({ ...vide, famille: "LED", qte_led: 207 })).toBe(3.5);
  });
  it("Thermitube : 10 000 m² = 3,5 jours (≈ 3 jours annoncés)", () => {
    expect(dureePose({ ...vide, famille: "THERMITUBE", surface_m2: 10000 })).toBe(3.5);
  });
  it("au moins une demi-journée", () => {
    expect(dureePose({ ...vide, famille: "DESTRAT", qte_destrat: 1 })).toBe(0.5);
  });
});

describe("dates", () => {
  it("saute le week-end", () => {
    expect(dateFin("2026-12-10", 4)).toBe("2026-12-15"); // jeu → mar
    expect(dateFin("2026-12-07", 1)).toBe("2026-12-07");
    expect(dateFin("2026-12-07", 0.5)).toBe("2026-12-07");
  });
  it("J-7", () => {
    expect(dateLimiteJ7("2026-12-18")).toBe("2026-12-11");
  });
  it("détecte un chevauchement", () => {
    expect(chevauche({ debut: "2026-12-07", fin: "2026-12-10" }, { debut: "2026-12-10", fin: "2026-12-11" })).toBe(true);
    expect(chevauche({ debut: "2026-12-07", fin: "2026-12-09" }, { debut: "2026-12-10", fin: "2026-12-11" })).toBe(false);
  });
});

describe("bon de commande", () => {
  const grille: Record<string, number> = { "Pose aérotherme": 450, "Pose déstratificateur": 300, "Visite technique": 150, "Pose LED agricole": 18, "Pose LED tertiaire": 21 };
  const tarif = (l: string) => grille[l] ?? null;
  it("SARL API : 6 aéros, 4 destrats", () => {
    const l = lignesBon("pose", { ...vide, famille: "AERO", qte_aero: 6, qte_destrat: 4, type_entreprise: "Ind" }, tarif);
    expect(l.reduce((s, x) => s + x.quantite * x.prix_unitaire, 0)).toBe(3900);
  });
  it("LED agricole vs tertiaire", () => {
    expect(lignesBon("pose", { ...vide, famille: "LED", qte_led: 100, type_entreprise: "Agri" }, tarif)[0].prix_unitaire).toBe(18);
    expect(lignesBon("pose", { ...vide, famille: "LED", qte_led: 100, type_entreprise: "Bat" }, tarif)[0].prix_unitaire).toBe(21);
  });
  it("visite technique", () => {
    expect(lignesBon("vt", { ...vide, famille: "AERO", type_entreprise: null }, tarif)).toEqual([{ libelle: "Visite technique", quantite: 1, prix_unitaire: 150 }]);
  });
});
