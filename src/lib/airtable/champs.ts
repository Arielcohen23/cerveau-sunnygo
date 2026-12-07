/**
 * Champs de la table Client (base SunnyGo CEE) lus par le Cerveau.
 * On travaille par identifiant de champ : renommer un champ dans Airtable ne casse rien.
 * Lecture seule, sauf les champs listés dans CHAMPS_ECRITURE.
 */
export const BASE_ID = "app2vNV8vhaVXaxm9";
export const TABLE_CLIENT = "tblBr8VupS64PsUxg";

export const CHAMPS = {
  nomEntreprise: "fld7lteFQCwS7gAcX",
  typeProduit: "fldWRbr5tglXkc5Ak",
  statutConversion: "flduGzyqNIA6XrsjF",
  statutFinalisation: "fldHBUxhcGuyOeicc",
  statutAdmin: "fldJYpjBNDgCmO3R7",
  statutFacturation: "fldjwMzJ6vCOo68gp",
  typeEntreprise: "fldaUE3f71M4Lpv4g",
  adresseTravaux: "fldeHsEX4Wn1bY0lK",
  adresse: "fldrkQceOee2qaxgy",
  codePostal: "fldP0ce7hv3ygOQMC",
  ville: "fldfVVWeUT1ZkgaBB",
  latitude: "fldFbgQZaVJhD4Uob",
  longitude: "fldbgnUDdmf5olflI",
  surface: "fldnCOdePeoycolcs",
  nbAeroAPoser: "fldBK4YcS44xP03je",
  nbDestratAPoser: "fldMwjMEjhUu2U7W7",
  nbProduit1: "fldyOtYqrVA6UD2bl",
  nbProduit2: "fldrVAefhDZEC7pqy",
  nbLedDevis: "fldMFE8gYVRbToXuD",
  nbLedReel: "fldFhVazizLgQSB1m",
  nbVmcSerre: "fldHIbxbtYFdmKtGt",
  dateSignature: "fldKNdl9NJm4seDfc",
  dateVt: "fldcFaoNlpAVG12PQ",
  dateInstallation: "fldwFJhSOrkaJc2vH",
  dateEnvoiFacturation: "fldoCYHjR6sk6I6pG",
  primeAero: "fldHgQ26DdSENYvZH",
  primeDestrat: "fldXcd15lNF0X6igz",
  primeLedUnitaire: "fldi1Cm3HuYRVICGL",
  primeVmcSerre: "fldluDW7UTXuDoUfq",
  primeStockageEau: "fldOT1YJKhnILnI28",
  primeVentilateur: "fldeeZxToAd92IieP",
  nomProduit1: "fld38kdTDxfoIgdVi",
  secteurPoseurs: "fldGbPm4ajekS5MQX",
} as const;

/** Champs que le Cerveau a le droit d'écrire (validé par Andy le 05/12/2026). */
export const CHAMPS_ECRITURE = {
  statutFinalisation: CHAMPS.statutFinalisation,
  dateVt: CHAMPS.dateVt,
  dateInstallation: CHAMPS.dateInstallation,
} as const;

export const STATUT_DEVIS_SIGNE = "Devis signé";

/** Statuts de finalisation qui sortent un dossier du carnet « à poser ». */
export const STATUTS_HORS_CARNET = [
  "Installation validé",
  "Dossier complet",
  "Annulé",
  "Autres entreprise a vérifié",
  "Auto-installation",
];

/** Type produit Airtable → famille du Cerveau (null = hors périmètre). */
export const FAMILLE_PAR_TYPE: Record<string, string | null> = {
  "AÉROTHERME + DESTRATIFICATEUR": "AERO",
  DESTRATIFICATEUR: "DESTRAT",
  "LED INTÉRIEUR": "LED",
  VENTILATEUR: "VENTILATEUR",
  "VMC DOUBLE FLUX POUR SERRE": "VMC",
  "STOCKAGE D'EAU": "THERMITUBE",
  "LED EXTÉRIEUR": null,
  DESHUMIDIFICATEUR: null,
  "DOUBLE PAROIS GONFLABLE": null,
  "HP FLOTTANTE": null,
  "PAC TERTIAIRE": null,
  "PAC SERRE": null,
  "VMC TERTIAIRE": null,
};
