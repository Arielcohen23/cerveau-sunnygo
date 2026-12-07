import { describe, expect, it } from "vitest";
import { dateEncaissement, enEuros, pointBas, soldesHebdo, type Flux } from "./tresorerie";

describe("trésorerie", () => {
  const flux: Flux[] = [
    { date: "2026-12-08", montant: -72130, libelle: "Solde 120 aéros", categorie: "fournisseur", certitude: "certain" },
    { date: "2026-12-01", montant: -1000, libelle: "En retard", categorie: "poseur", certitude: "certain" },
    { date: "2026-12-21", montant: 50000, libelle: "Prime CEE", categorie: "cee", certitude: "estime" },
  ];

  it("compte les retards dans la première semaine", () => {
    const s = soldesHebdo(500000, "2026-12-07", flux, 4);
    expect(s[0].sorties).toBe(-73130);
    expect(s[0].solde).toBe(426870);
    expect(s[2].entrees).toBe(50000);
    expect(s[3].solde).toBe(476870);
  });

  it("trouve le point bas", () => {
    expect(pointBas(soldesHebdo(500000, "2026-12-07", flux, 4))?.debut).toBe("2026-12-07");
  });

  it("date d'encaissement d'une prime", () => {
    expect(dateEncaissement("2026-12-10", 26, "2026-12-07")).toBe("2027-01-05");
    expect(dateEncaissement("2026-10-01", 26, "2026-12-07")).toBe("2026-12-14");
  });

  it("convertit les dollars", () => {
    expect(enEuros(83871, "USD", 0.86)).toBeCloseTo(72129.06);
    expect(enEuros(1000, "EUR", 0.86)).toBe(1000);
  });
});
