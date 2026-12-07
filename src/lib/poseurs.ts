/** Règles sur les poseurs et leurs pièces (Annexe 3 du contrat-cadre). Fonctions pures, testées. */

export const TYPES_PIECES: Record<string, { libelle: string; validiteMois: number | null; saisieValidite: boolean }> = {
  kbis: { libelle: "Kbis / avis SIRENE", validiteMois: 3, saisieValidite: false },
  urssaf: { libelle: "Attestation de vigilance URSSAF", validiteMois: 6, saisieValidite: false },
  fiscale: { libelle: "Attestation de régularité fiscale", validiteMois: 6, saisieValidite: false },
  rc_pro: { libelle: "Assurance RC professionnelle", validiteMois: null, saisieValidite: true },
  decennale: { libelle: "Assurance décennale", validiteMois: null, saisieValidite: true },
  habilitation: { libelle: "Habilitations électriques / nacelle", validiteMois: null, saisieValidite: true },
  rib: { libelle: "RIB", validiteMois: null, saisieValidite: false },
};

/**
 * Pièces exigées selon la forme juridique.
 * Règle d'Andy : vigilance URSSAF et régularité fiscale demandées aux auto-entrepreneurs et entreprises individuelles,
 * pas aux sociétés.
 */
export function piecesRequises(forme: string | null): string[] {
  const base = ["kbis", "rc_pro", "decennale", "habilitation", "rib"];
  return forme === "societe" ? base : [...base.slice(0, 1), "urssaf", "fiscale", ...base.slice(1)];
}

function ajouterMois(d: string, n: number): string {
  const x = new Date(d + "T12:00:00Z");
  x.setUTCMonth(x.getUTCMonth() + n);
  return x.toISOString().slice(0, 10);
}

export interface Piece {
  type: string;
  date_document: string | null;
  date_validite: string | null;
  fichier: string | null;
}

export type EtatPiece = "valide" | "bientot" | "expiree" | "manquante";

/** Date de fin de validité : saisie (assurances) ou calculée depuis la date du document (Kbis 3 mois, URSSAF 6 mois…). */
export function finValidite(p: Piece): string | null {
  const t = TYPES_PIECES[p.type];
  if (!t) return p.date_validite;
  if (t.saisieValidite) return p.date_validite;
  if (t.validiteMois && p.date_document) return ajouterMois(p.date_document, t.validiteMois);
  return null;
}

export function etatPiece(p: Piece | undefined, aujourdhui: string): EtatPiece {
  if (!p || (!p.fichier && !p.date_document && !p.date_validite)) return "manquante";
  const fin = finValidite(p);
  if (!fin) return "valide";
  if (fin < aujourdhui) return "expiree";
  const dans30 = new Date(Date.parse(aujourdhui) + 30 * 86_400_000).toISOString().slice(0, 10);
  return fin <= dans30 ? "bientot" : "valide";
}

/** Un poseur peut recevoir des bons de commande si toutes ses pièces exigées sont valides (article 9.4). */
export function dossierComplet(forme: string | null, pieces: Piece[], aujourdhui: string): { complet: boolean; manquantes: string[] } {
  const manquantes = piecesRequises(forme).filter((t) => {
    const e = etatPiece(pieces.find((p) => p.type === t), aujourdhui);
    return e === "manquante" || e === "expiree";
  });
  return { complet: manquantes.length === 0, manquantes };
}

export const LIBELLES_FAMILLES: Record<string, string> = {
  AERO: "Aérothermes",
  DESTRAT: "Destrats",
  LED: "LED",
  VENTILATEUR: "Ventilateurs",
  VMC: "VMC serre",
  THERMITUBE: "Thermitube",
};

export const LIBELLES_STATUTS_POSEUR: Record<string, string> = {
  actif: "Actif",
  recrutement: "En recrutement",
  indisponible: "Indisponible",
};
