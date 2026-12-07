/** Trésorerie prévisionnelle (fonctions pures, testées). */
import { ajouterJours, lundi } from "./mrp/projection";

export type Certitude = "certain" | "estime" | "conditionne";

export interface Flux {
  date: string;          // AAAA-MM-JJ
  montant: number;       // EUR, positif = entrée, négatif = sortie
  libelle: string;
  categorie: string;     // fournisseur, transport, poseur, cee…
  certitude: Certitude;
}

export interface SemaineTreso {
  debut: string;
  entrees: number;
  sorties: number;
  solde: number;
}

/**
 * Solde semaine par semaine à partir du solde de départ.
 * Les flux en retard (date passée, non réglés) sont comptés dans la première semaine.
 */
export function soldesHebdo(depart: number, debut: string, flux: Flux[], semaines = 26): SemaineTreso[] {
  const out: SemaineTreso[] = [];
  let solde = depart;
  const d0 = lundi(debut);
  for (let i = 0; i < semaines; i++) {
    const deb = ajouterJours(d0, 7 * i);
    const fin = ajouterJours(deb, 7);
    const dedans = flux.filter((f) => f.date < fin && (i === 0 || f.date >= deb));
    const entrees = dedans.filter((f) => f.montant > 0).reduce((s, f) => s + f.montant, 0);
    const sorties = dedans.filter((f) => f.montant < 0).reduce((s, f) => s + f.montant, 0);
    solde += entrees + sorties;
    out.push({ debut: deb, entrees: Math.round(entrees), sorties: Math.round(sorties), solde: Math.round(solde) });
  }
  return out;
}

export function pointBas(s: SemaineTreso[]): SemaineTreso | null {
  return s.reduce<SemaineTreso | null>((m, x) => (m === null || x.solde < m.solde ? x : m), null);
}

/** Date d'encaissement d'une prime CEE : fin de pose + délai de la famille ; si déjà passée, dans 7 jours. */
export function dateEncaissement(finPose: string, delaiJours: number, aujourdhui: string): string {
  const d = ajouterJours(finPose, delaiJours);
  return d < aujourdhui ? ajouterJours(aujourdhui, 7) : d;
}

export function enEuros(montant: number, devise: string, tauxUsd: number): number {
  return devise === "USD" ? montant * tauxUsd : montant;
}
