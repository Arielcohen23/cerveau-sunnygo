import { describe, expect, it } from "vitest";
import { dossierComplet, etatPiece, finValidite, piecesRequises } from "./poseurs";

describe("pièces des poseurs", () => {
  it("n'exige pas URSSAF ni fiscale d'une société", () => {
    expect(piecesRequises("societe")).not.toContain("urssaf");
    expect(piecesRequises("ei")).toContain("urssaf");
    expect(piecesRequises(null)).toContain("fiscale");
  });

  it("calcule la validité du Kbis à 3 mois et de l'URSSAF à 6 mois", () => {
    expect(finValidite({ type: "kbis", date_document: "2026-10-01", date_validite: null, fichier: "x" })).toBe("2027-01-01");
    expect(finValidite({ type: "urssaf", date_document: "2026-10-01", date_validite: null, fichier: "x" })).toBe("2027-04-01");
  });

  it("classe une pièce valide, bientôt expirée, expirée ou manquante", () => {
    const j = "2026-12-07";
    expect(etatPiece(undefined, j)).toBe("manquante");
    expect(etatPiece({ type: "rc_pro", date_document: null, date_validite: "2027-06-30", fichier: "x" }, j)).toBe("valide");
    expect(etatPiece({ type: "rc_pro", date_document: null, date_validite: "2026-12-20", fichier: "x" }, j)).toBe("bientot");
    expect(etatPiece({ type: "decennale", date_document: null, date_validite: "2026-11-30", fichier: "x" }, j)).toBe("expiree");
    expect(etatPiece({ type: "rib", date_document: null, date_validite: null, fichier: "x" }, j)).toBe("valide");
  });

  it("bloque les bons de commande si une pièce exigée manque ou a expiré", () => {
    const j = "2026-12-07";
    const r = dossierComplet("societe", [
      { type: "kbis", date_document: "2026-11-01", date_validite: null, fichier: "x" },
      { type: "rc_pro", date_document: null, date_validite: "2027-01-01", fichier: "x" },
      { type: "decennale", date_document: null, date_validite: "2026-11-30", fichier: "x" },
      { type: "rib", date_document: null, date_validite: null, fichier: "x" },
    ], j);
    expect(r.complet).toBe(false);
    expect(r.manquantes).toEqual(["decennale", "habilitation"]);
  });
});
