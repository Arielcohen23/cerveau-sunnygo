import "server-only";
import { aujourdhuiParis, etatDesStocks } from "./cerveau";
import { requete } from "./db";
import { ajouterJours } from "./mrp/projection";
import { dateEncaissement, enEuros, type Flux } from "./tresorerie";

const PRIX_ARTICLE: Record<string, string> = { AERO: "AERO-ELEC", LED: "LED-250W", THERMITUBE: "THERMITUBE-100M", VENTILATEUR: "VENT-18.5" };

export async function departTresorerie(): Promise<{ montant: number; date: string }> {
  const [p] = await requete<{ valeur: { montant: number; date: string } }>("select valeur from parametres where cle = 'tresorerie_depart'");
  return { montant: Number(p?.valeur?.montant ?? 0), date: p?.valeur?.date ?? aujourdhuiParis() };
}

export async function fluxTresorerie(options: { achatsRecommandes: boolean }): Promise<{ flux: Flux[]; nonPlanifie: number; taux: number }> {
  const aujourdhui = aujourdhuiParis();
  const [t] = await requete<{ v: string }>("select valeur::text v from parametres where cle = 'taux_usd_eur'");
  const taux = Number(t?.v ?? 0.86);
  const flux: Flux[] = [];

  // 1. Échéances fournisseurs non payées
  const ech = await requete<{ type: string; montant: string; devise: string; date_due: string | null; article: string | null; fournisseur: string | null }>(
    `select e.type, e.montant, e.devise, to_char(e.date_due,'YYYY-MM-DD') date_due,
            (select a.libelle from lignes_commande l join references_articles a on a.id = l.article_id where l.commande_id = e.commande_id limit 1) article,
            f.nom fournisseur
     from echeances e left join commandes c on c.id = e.commande_id left join fournisseurs f on f.id = c.fournisseur_id
     where e.date_payee is null and coalesce(c.statut,'') <> 'annulee'`,
  );
  for (const e of ech) {
    flux.push({
      date: e.date_due ?? ajouterJours(aujourdhui, 30),
      montant: -Math.round(enEuros(Number(e.montant), e.devise, taux)),
      libelle: `${e.type[0].toUpperCase()}${e.type.slice(1)} ${e.article ?? ""} ${e.fournisseur ? `(${e.fournisseur})` : ""}`.trim(),
      categorie: e.type === "transport" || e.type === "douane" ? "transport" : "fournisseur",
      certitude: e.date_due ? "certain" : "conditionne",
    });
  }

  // 2. Poseurs : bons de commande des interventions à venir, payés ~30 jours après la fin
  const poses = await requete<{ fin: string; montant: string; client: string | null }>(
    `select to_char(coalesce(i.date_fin_prevue,i.date_debut_prevue),'YYYY-MM-DD') fin, b.montant_ht montant, d.nom_entreprise client
     from bons_commande b join interventions i on i.id = b.intervention_id left join dossiers d on d.airtable_id = b.dossier_airtable_id
     where b.statut <> 'refuse' and i.statut in ('planifiee','demarree','terminee')`,
  );
  for (const p of poses) {
    flux.push({ date: ajouterJours(p.fin, 30), montant: -Number(p.montant), libelle: `Poseur — ${p.client ?? "chantier"}`, categorie: "poseur", certitude: "estime" });
  }

  // 3. Encaissements des primes CEE
  const cee = await requete<{ client: string | null; prime: string; fin: string | null; delai: number; source: string }>(
    `select d.nom_entreprise client, d.montant_prime_ht prime, f.delai_encaissement_j delai,
            coalesce(to_char(i.fin,'YYYY-MM-DD'), to_char(d.date_installation at time zone 'Europe/Paris','YYYY-MM-DD')) fin,
            case when not d.actif then 'installe' when i.fin is not null then 'planifie' when d.date_installation is not null then 'airtable' else 'sans_date' end source
     from dossiers d join familles f on f.code = d.famille
       left join lateral (select max(coalesce(x.date_fin_prevue,x.date_debut_prevue)) fin from interventions x
                          where x.dossier_airtable_id = d.airtable_id and x.type = 'pose' and x.statut <> 'annulee') i on true
     where d.montant_prime_ht > 0
       and (d.actif or (d.statut_finalisation in ('Installation validé','Dossier complet')
                        and coalesce(d.statut_facturation,'') not in ('Dossier Payé','Refusé')))`,
  );
  let nonPlanifie = 0;
  for (const c of cee) {
    // Une date Airtable déjà passée sur un dossier encore à poser n'est plus fiable : à replanifier.
    if (c.source === "sans_date" || !c.fin || (c.source === "airtable" && c.fin < aujourdhui)) {
      nonPlanifie += Number(c.prime);
      continue;
    }
    flux.push({
      date: dateEncaissement(c.fin, c.delai, aujourdhui),
      montant: Number(c.prime),
      libelle: `Prime CEE — ${c.client ?? "dossier"}`,
      // Dossiers déjà posés mais pas encore payés : date d'encaissement incertaine, comptés à part.
      categorie: c.source === "installe" ? "cee_attente" : "cee",
      certitude: "estime",
    });
  }

  // 4. Achats recommandés par le Cerveau (pas encore commandés)
  if (options.achatsRecommandes) {
    const etats = await etatDesStocks(aujourdhui);
    const prix = await requete<{ code: string; prix: string | null; devise: string; transport: string | null }>(
      "select code, prix_achat prix, devise, transport_unitaire_eur transport from references_articles",
    );
    for (const e of etats) {
      if (e.projection.quantiteACommander <= 0) continue;
      const a = prix.find((p) => p.code === PRIX_ARTICLE[e.famille]);
      if (!a?.prix) continue;
      const total = enEuros(e.projection.quantiteACommander * Number(a.prix), a.devise, taux) + e.projection.quantiteACommander * Number(a.transport ?? 0);
      const quand = e.projection.dateLimiteCommande && e.projection.dateLimiteCommande > aujourdhui ? e.projection.dateLimiteCommande : aujourdhui;
      flux.push({ date: quand, montant: -Math.round(total), libelle: `Achat recommandé : ${e.projection.quantiteACommander} ${e.unite} ${e.libelle}`, categorie: "fournisseur", certitude: "conditionne" });
    }
  }

  return { flux, nonPlanifie, taux };
}
