import { CHAMPS, FAMILLE_PAR_TYPE, STATUTS_HORS_CARNET, STATUT_DEVIS_SIGNE } from "./champs";

/** Prime CEE HT maximale plausible par luminaire LED (au-delà : anomalie signalée, prime ignorée). */
export const PRIME_LED_MAX = 1000;

/** Valeurs brutes d'un enregistrement Airtable, indexées par identifiant de champ. */
export type ValeursAirtable = Record<string, unknown>;

export interface Dossier {
  airtable_id: string;
  nom_entreprise: string | null;
  type_produit: string | null;
  famille: string | null;
  statut_conversion: string | null;
  statut_finalisation: string | null;
  statut_admin: string | null;
  statut_facturation: string | null;
  type_entreprise: string | null;
  adresse_travaux: string | null;
  code_postal: string | null;
  ville: string | null;
  latitude: number | null;
  longitude: number | null;
  surface_m2: number | null;
  qte_aero: number | null;
  qte_destrat: number | null;
  qte_produit_1: number | null;
  qte_led: number | null;
  qte_led_reel: number | null;
  qte_vmc: number | null;
  reference_produit: string | null;
  secteur_poseurs: string | null;
  date_signature: string | null;
  date_vt: string | null;
  date_installation: string | null;
  date_envoi_facturation: string | null;
  montant_prime_ht: number | null;
  actif: boolean;
}

/** Texte d'une cellule : accepte le format REST (chaîne) et le format objet {name}. Espaces superflus retirés. */
export function texte(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "string") return v.trim() || null;
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) return texte(v[0]);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (typeof o.name === "string") return o.name.trim() || null;
    if (o.valuesByLinkedRecordId && typeof o.valuesByLinkedRecordId === "object") {
      const vals = Object.values(o.valuesByLinkedRecordId as Record<string, unknown>).flat();
      return texte(vals[0]);
    }
  }
  return null;
}

/** Nombre d'une cellule ; les erreurs de formule ({error}) et les textes non numériques donnent null. */
export function nombre(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  if (Array.isArray(v)) return nombre(v[0]);
  return null;
}

/** Montant positif ou null (certaines formules de prime renvoient des valeurs négatives hors produit). */
function montant(v: unknown): number | null {
  const n = nombre(v);
  return n !== null && n > 0 ? Math.round(n * 100) / 100 : null;
}

function date(v: unknown): string | null {
  const t = texte(v);
  return t && !Number.isNaN(Date.parse(t)) ? t : null;
}

function positif(n: number | null): number | null {
  return n !== null && n > 0 ? n : null;
}

export function estDansLeCarnet(d: Pick<Dossier, "famille" | "statut_conversion" | "statut_finalisation">): boolean {
  return (
    d.famille !== null &&
    d.statut_conversion === STATUT_DEVIS_SIGNE &&
    !STATUTS_HORS_CARNET.includes(d.statut_finalisation ?? "")
  );
}

/** Calcule la prime CEE HT du dossier selon sa famille. */
function primeHt(famille: string | null, f: ValeursAirtable, qteLed: number | null): number | null {
  switch (famille) {
    case "AERO": {
      const a = montant(f[CHAMPS.primeAero]) ?? 0;
      const d = montant(f[CHAMPS.primeDestrat]) ?? 0;
      return a + d > 0 ? a + d : null;
    }
    case "DESTRAT":
      return montant(f[CHAMPS.primeDestrat]);
    case "LED": {
      const pu = montant(f[CHAMPS.primeLedUnitaire]);
      // Garde-fou : une prime au-delà de PRIME_LED_MAX par luminaire est une erreur de formule dans Airtable.
      if (pu !== null && pu > PRIME_LED_MAX) return null;
      return pu && qteLed ? Math.round(pu * qteLed * 100) / 100 : null;
    }
    case "VMC":
      return montant(f[CHAMPS.primeVmcSerre]);
    case "THERMITUBE":
      return montant(f[CHAMPS.primeStockageEau]);
    case "VENTILATEUR":
      return montant(f[CHAMPS.primeVentilateur]);
    default:
      return null;
  }
}

export function versDossier(id: string, f: ValeursAirtable): Dossier {
  const typeProduit = texte(f[CHAMPS.typeProduit]);
  const famille = typeProduit ? (FAMILLE_PAR_TYPE[typeProduit] ?? null) : null;
  const qteLed = positif(nombre(f[CHAMPS.nbLedDevis]));
  const qteLedReel = positif(nombre(f[CHAMPS.nbLedReel]));

  const d: Dossier = {
    airtable_id: id,
    nom_entreprise: texte(f[CHAMPS.nomEntreprise]),
    type_produit: typeProduit,
    famille,
    statut_conversion: texte(f[CHAMPS.statutConversion]),
    statut_finalisation: texte(f[CHAMPS.statutFinalisation]),
    statut_admin: texte(f[CHAMPS.statutAdmin]),
    statut_facturation: texte(f[CHAMPS.statutFacturation]),
    type_entreprise: texte(f[CHAMPS.typeEntreprise]),
    adresse_travaux: texte(f[CHAMPS.adresseTravaux]) ?? texte(f[CHAMPS.adresse]),
    code_postal: texte(f[CHAMPS.codePostal]),
    ville: texte(f[CHAMPS.ville]),
    latitude: nombre(f[CHAMPS.latitude]),
    longitude: nombre(f[CHAMPS.longitude]),
    surface_m2: positif(nombre(f[CHAMPS.surface])),
    qte_aero: positif(nombre(f[CHAMPS.nbAeroAPoser])),
    qte_destrat: positif(nombre(f[CHAMPS.nbDestratAPoser])),
    qte_produit_1: positif(nombre(f[CHAMPS.nbProduit1])),
    qte_led: famille === "LED" ? qteLed : null,
    qte_led_reel: famille === "LED" ? qteLedReel : null,
    qte_vmc: famille === "VMC" ? positif(nombre(f[CHAMPS.nbVmcSerre])) : null,
    reference_produit: texte(f[CHAMPS.nomProduit1]),
    secteur_poseurs: texte(f[CHAMPS.secteurPoseurs]),
    date_signature: date(f[CHAMPS.dateSignature]),
    date_vt: date(f[CHAMPS.dateVt]),
    date_installation: date(f[CHAMPS.dateInstallation]),
    date_envoi_facturation: date(f[CHAMPS.dateEnvoiFacturation]),
    montant_prime_ht: primeHt(famille, f, qteLedReel ?? qteLed),
    actif: false,
  };
  d.actif = estDansLeCarnet(d);
  return d;
}

/** Quantité à poser exprimée dans l'unité de stock de la famille. */
export function quantitesAPoser(d: Dossier): Record<string, number> {
  switch (d.famille) {
    case "AERO":
      return { AERO: d.qte_aero ?? 0, DESTRAT: d.qte_destrat ?? 0 };
    case "DESTRAT":
      return { DESTRAT: d.qte_destrat ?? 0 };
    case "LED":
      return { LED: d.qte_led ?? 0 };
    case "VENTILATEUR":
      return { VENTILATEUR: d.qte_produit_1 ?? 0 };
    case "VMC":
      return { VMC: d.qte_vmc ?? 0 };
    case "THERMITUBE":
      return { THERMITUBE: d.surface_m2 ?? 0 };
    default:
      return {};
  }
}
