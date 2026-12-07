import { describe, expect, it } from "vitest";
import { CHAMPS } from "./champs";
import { estDansLeCarnet, versDossier } from "./mapping";

const base = {
  [CHAMPS.nomEntreprise]: "Test",
  [CHAMPS.statutConversion]: { name: "Devis signé " },
};

describe("conversion des dossiers Airtable", () => {
  it("lit les valeurs au format objet ou texte et retire les espaces", () => {
    const d = versDossier("rec1", { ...base, [CHAMPS.typeProduit]: "AÉROTHERME + DESTRATIFICATEUR", [CHAMPS.statutFinalisation]: { name: "Installation planifié " }, [CHAMPS.nbAeroAPoser]: 6, [CHAMPS.nbDestratAPoser]: 4 });
    expect(d.famille).toBe("AERO");
    expect(d.statut_conversion).toBe("Devis signé");
    expect(d.qte_aero).toBe(6);
    expect(d.actif).toBe(true);
  });
  it("sort du carnet les installations validées", () => {
    expect(estDansLeCarnet({ famille: "LED", statut_conversion: "Devis signé", statut_finalisation: "Installation validé" })).toBe(false);
  });
  it("ignore les formules de prime négatives", () => {
    const d = versDossier("rec2", { ...base, [CHAMPS.typeProduit]: "AÉROTHERME + DESTRATIFICATEUR", [CHAMPS.primeAero]: -650, [CHAMPS.primeDestrat]: 1000 });
    expect(d.montant_prime_ht).toBe(1000);
  });
  it("écarte une prime LED aberrante par luminaire", () => {
    const ok = versDossier("rec3", { ...base, [CHAMPS.typeProduit]: { name: "LED INTÉRIEUR" }, [CHAMPS.nbLedDevis]: 100, [CHAMPS.primeLedUnitaire]: 64.35 });
    const ko = versDossier("rec4", { ...base, [CHAMPS.typeProduit]: { name: "LED INTÉRIEUR" }, [CHAMPS.nbLedDevis]: 280, [CHAMPS.primeLedUnitaire]: 17875 });
    expect(ok.montant_prime_ht).toBe(6435);
    expect(ko.montant_prime_ht).toBeNull();
  });
});
