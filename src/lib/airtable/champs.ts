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

export interface ChampEcriture {
  id: string;
  /** Colonne de la copie locale (table dossiers) mise à jour après une écriture réussie. */
  colonne: string;
  type: "texte" | "nombre" | "date" | "choix";
  libelle: string;
  /** Champ « forcé » : vide dans Airtable = la formule reprend la valeur calculée (copie locale corrigée à la synchro suivante). */
  surcharge?: boolean;
}

/** Champs que le Cerveau a le droit d'écrire (validé par Andy le 05/12/2026). */
export const CHAMPS_ECRITURE = {
  statutFinalisation: { id: CHAMPS.statutFinalisation, colonne: "statut_finalisation", type: "choix", libelle: "Statut de finalisation" },
  dateVt: { id: CHAMPS.dateVt, colonne: "date_vt", type: "date", libelle: "Date de VT" },
  dateInstallation: { id: CHAMPS.dateInstallation, colonne: "date_installation", type: "date", libelle: "Date d'installation" },
} as const satisfies Record<string, ChampEcriture>;

/**
 * Champs prêts à être modifiés depuis la fiche chantier, mais PAS encore autorisés :
 * ils restent en lecture seule tant qu'Andy n'a pas validé leur passage dans CHAMPS_ECRITURE.
 */
export const CHAMPS_ECRITURE_EN_ATTENTE = {
  adresseTravaux: { id: CHAMPS.adresseTravaux, colonne: "adresse_travaux", type: "texte", libelle: "Adresse des travaux" },
  codePostal: { id: CHAMPS.codePostal, colonne: "code_postal", type: "texte", libelle: "Code postal" },
  ville: { id: CHAMPS.ville, colonne: "ville", type: "texte", libelle: "Ville" },
  latitude: { id: CHAMPS.latitude, colonne: "latitude", type: "nombre", libelle: "Latitude" },
  longitude: { id: CHAMPS.longitude, colonne: "longitude", type: "nombre", libelle: "Longitude" },
  secteurPoseurs: { id: CHAMPS.secteurPoseurs, colonne: "secteur_poseurs", type: "texte", libelle: "Secteur poseurs" },
  nbAeroForce: { id: "fldYrRoS2CgNavOqR", colonne: "qte_aero", type: "nombre", libelle: "Aérothermes à poser", surcharge: true },
  nbDestratForce: { id: "fldBXuzkAiu2ObHyI", colonne: "qte_destrat", type: "nombre", libelle: "Destrats à poser", surcharge: true },
  nbLedReel: { id: CHAMPS.nbLedReel, colonne: "qte_led_reel", type: "nombre", libelle: "LED réellement installées" },
  surface: { id: CHAMPS.surface, colonne: "surface_m2", type: "nombre", libelle: "Surface (m²)" },
} as const satisfies Record<string, ChampEcriture>;

/** Choix du statut de finalisation dans Airtable (liste fermée : le Cerveau n'en crée jamais de nouveau). */
export const STATUTS_FINALISATION = [
  "En attente VT installation", "VT Installation", "Prêt a être installé", "Livraison a effectué", "Livraison transmis au transporteur ",
  "En cours de livraison", "Livraison effectué", "Installation transmise au planificateur ", "Installation a planifié", "Installation planifié",
  "Installation a décalé", "Installation en cours", "Installation validé", "Dossier complet", "SAV", "AS SÉCURITÉ ", "Auto-installation",
  "Autres entreprise a vérifié", "Annulé",
];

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
