/**
 * Règles d'alertes du Cerveau. Fonctions pures : elles reçoivent des faits et renvoient des alertes,
 * sans rien écrire ni envoyer. L'enregistrement (anti-doublon par « cle ») se fait ailleurs.
 */
import { ajouterJours, type Projection } from "../mrp/projection";

export type Criticite = "critique" | "haute" | "moyenne" | "info";

export interface Alerte {
  code_regle: string;
  cle: string;
  probleme: string;
  cause: string | null;
  criticite: Criticite;
  date_limite: string | null;
  impact_operationnel: string | null;
  impact_financier: number | null;
  solution: string | null;
  responsable: string | null;
  objet_type: string | null;
  objet_id: string | null;
}

function joursEntre(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}

function dateFr(d: string): string {
  const [y, m, j] = d.split("-");
  return `${j}/${m}/${y}`;
}

const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

export interface FaitsFamille {
  famille: string;
  libelle: string;
  responsable: string | null;
  aujourdhui: string;
  projection: Projection;
  /** Valeur moyenne de la prime CEE HT par unité, pour chiffrer l'impact d'une rupture. */
  primeParUnite: number | null;
  /** Délai d'appro (jours) ; 0 si commande au besoin (destrats). */
  delaiApproJours: number;
  surCommande: boolean;
  /** « unités », « rouleaux »… */
  unite?: string;
  /** Équipes de pose actives pour cette famille. */
  equipes?: number;
}

/** Rupture prévue et commande à lancer, pour une famille gérée en stock. */
export function alertesStock(f: FaitsFamille): Alerte[] {
  const out: Alerte[] = [];
  const p = f.projection;
  const u = f.unite ?? "unités";
  if (f.surCommande) return out;

  if (f.equipes === 0 && p.semaines.length > 0 && f.projection.manqueTotal + p.semaines[0].stockDebut > 0) {
    out.push({
      code_regle: "AUCUNE_EQUIPE",
      cle: `AUCUNE_EQUIPE:${f.famille}`,
      probleme: `${f.libelle} : aucune équipe de pose active`,
      cause: "Aucun poseur actif n'est rattaché à cette famille de produits.",
      criticite: "haute",
      date_limite: null,
      impact_operationnel: "Le carnet de cette famille ne peut pas avancer.",
      impact_financier: null,
      solution: "Affecter ou recruter une équipe, puis la rattacher à la famille dans la fiche poseur.",
      responsable: "Sofiane",
      objet_type: "famille",
      objet_id: f.famille,
    });
  }

  if (p.dateRupture) {
    const dans = joursEntre(f.aujourdhui, p.dateRupture);
    // Critique si une commande passée aujourd'hui ne peut plus arriver à temps.
    const seuil = Math.max(14, f.delaiApproJours);
    const criticite: Criticite = dans <= seuil ? "critique" : dans <= seuil + 30 ? "haute" : "moyenne";
    const nonCouvert = p.manqueTotal;
    out.push({
      code_regle: "RUPTURE_PREVUE",
      cle: `RUPTURE_PREVUE:${f.famille}`,
      probleme: `${f.libelle} : rupture de stock prévue le ${dateFr(p.dateRupture)}`,
      cause: `Le stock et les réceptions prévues ne couvrent pas le rythme de pose actuel.`,
      criticite,
      date_limite: p.dateRupture,
      impact_operationnel: `Les poses s'arrêtent faute de stock. ${nf.format(nonCouvert)} ${u} du carnet ne sont couverts par aucun stock ni aucune réception prévue.`,
      impact_financier: f.primeParUnite && nonCouvert > 0 ? Math.round(nonCouvert * f.primeParUnite) : null,
      solution:
        p.quantiteACommander > 0
          ? `Commander ${nf.format(p.quantiteACommander)} ${u}.`
          : `Avancer une réception ou réduire le rythme de pose.`,
      responsable: f.responsable,
      objet_type: "famille",
      objet_id: f.famille,
    });
  }

  if (p.quantiteACommander > 0) {
    const limite = p.dateLimiteCommande;
    const retard = limite !== null && limite < f.aujourdhui;
    const bientot = limite !== null && joursEntre(f.aujourdhui, limite) <= 14;
    out.push({
      code_regle: "COMMANDE_A_LANCER",
      cle: `COMMANDE_A_LANCER:${f.famille}`,
      probleme: retard
        ? `${f.libelle} : commande de ${nf.format(p.quantiteACommander)} ${u} en retard`
        : `${f.libelle} : commander ${nf.format(p.quantiteACommander)} ${u}${limite ? ` avant le ${dateFr(limite)}` : ""}`,
      cause: `Il manque ${nf.format(p.manqueTotal)} ${u} pour couvrir le carnet signé.`,
      criticite: retard || bientot ? "critique" : "haute",
      date_limite: limite,
      impact_operationnel: retard
        ? `Commandée aujourd'hui, la marchandise arriverait vers le ${dateFr(p.arriveeSiCommandeAujourdhui)}.`
        : null,
      impact_financier: null,
      solution: `Préparer la commande (validation humaine obligatoire avant envoi et paiement).`,
      responsable: f.responsable,
      objet_type: "famille",
      objet_id: f.famille,
    });
  }
  return out;
}

export interface FaitsIntervention {
  id: string;
  libelle: string;
  datePose: string;
  besoinDestrats: boolean;
  destratsCommandes: boolean;
  besoinNacelle: boolean;
  nacelleReservee: boolean;
  besoinMaterielElec: boolean;
  materielElecCommande: boolean;
  poseurAffecte: boolean;
}

/** Contrôles J-7 avant une pose : ne bloque pas, alerte (décision d'Andy). */
export function alertesJ7(i: FaitsIntervention, aujourdhui: string, delaiJ7 = 7): Alerte[] {
  const manquants: string[] = [];
  if (i.besoinDestrats && !i.destratsCommandes) manquants.push("destratificateurs non commandés");
  if (i.besoinMaterielElec && !i.materielElecCommande) manquants.push("matériel électrique non commandé");
  if (i.besoinNacelle && !i.nacelleReservee) manquants.push("nacelle non réservée");
  if (!i.poseurAffecte) manquants.push("aucun poseur affecté");
  if (manquants.length === 0) return [];

  const limite = ajouterJours(i.datePose, -delaiJ7);
  if (aujourdhui < ajouterJours(limite, -7)) return []; // trop tôt pour alerter
  const dans = joursEntre(aujourdhui, i.datePose);
  return [
    {
      code_regle: "J7_PREREQUIS",
      cle: `J7_PREREQUIS:${i.id}`,
      probleme: `${i.libelle} : ${manquants.length} prérequis manquant${manquants.length > 1 ? "s" : ""} pour la pose du ${dateFr(i.datePose)}`,
      cause: manquants.join(", "),
      criticite: dans <= 3 ? "critique" : aujourdhui >= limite ? "haute" : "moyenne",
      date_limite: limite,
      impact_operationnel: "La pose ne sera pas bloquée mais risque d'être incomplète ou décalée.",
      impact_financier: null,
      solution: "Commander et réserver ce qui manque, ou décaler la pose.",
      responsable: "Sofiane",
      objet_type: "intervention",
      objet_id: i.id,
    },
  ];
}
