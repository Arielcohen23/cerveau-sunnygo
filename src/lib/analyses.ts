import "server-only";
import { PRIME_LED_MAX } from "./airtable/mapping";
import { CHAMPS } from "./airtable/champs";
import { aujourdhuiParis, etatDesStocks } from "./cerveau";
import { requete } from "./db";
import { fmtDate, fmtEurosCourt, fmtNombre } from "./format";
import { LIBELLES_FAMILLES } from "./poseurs";

export interface Analyse {
  type: "Regroupement" | "Rupture" | "Données" | "Poseurs" | "Planning";
  titre: string;
  detail: string;
  lien?: string;
}

/** Analyses calculées à chaque affichage sur les vraies données (aucune IA nécessaire). */
export async function analysesDuJour(): Promise<Analyse[]> {
  const aujourdhui = aujourdhuiParis();
  const out: Analyse[] = [];

  const zones = await requete<{ departement: string; famille: string; n: number; prime: string; clients: string }>(
    `select d.departement, d.famille, count(*)::int n, coalesce(sum(d.montant_prime_ht),0) prime,
            string_agg(distinct d.nom_entreprise, ', ') clients
     from dossiers d
     where d.actif and d.departement is not null
       and not exists (select 1 from interventions i where i.dossier_airtable_id = d.airtable_id and i.type = 'pose' and i.statut <> 'annulee')
       and not exists (select 1 from poseurs p where p.statut = 'actif' and d.departement = any(p.departements) and d.famille = any(p.familles))
     group by d.departement, d.famille having count(*) >= 4 order by count(*) desc limit 4`,
  );
  for (const z of zones) {
    out.push({
      type: "Regroupement",
      titre: `${z.n} chantiers ${LIBELLES_FAMILLES[z.famille] ?? z.famille} non planifiés dans le ${z.departement}`,
      detail: `${fmtEurosCourt(Number(z.prime))} de primes, aucun poseur local. Une tournée regrouperait : ${z.clients.slice(0, 160)}${z.clients.length > 160 ? "…" : ""}`,
      lien: `/chantiers?dep=${z.departement}&famille=${z.famille}`,
    });
  }

  const etats = await etatDesStocks(aujourdhui);
  for (const e of etats.filter((x) => x.projection.dateRupture)) {
    out.push({
      type: "Rupture",
      titre: `${e.libelle} : stock épuisé le ${fmtDate(e.projection.dateRupture)}`,
      detail: `${fmtNombre(e.stockPhysique)} en stock, ${fmtNombre(e.enTransit)} en transit pour ${fmtNombre(e.carnet)} ${e.unite} à poser avec ${e.equipes} équipe(s). À commander : ${fmtNombre(e.projection.quantiteACommander)}.`,
      lien: "/approvisionnements",
    });
  }

  const [q] = await requete<{ dates_passees: number; led_aberrantes: number; sans_prime: number; sans_coord: number }>(
    `select count(*) filter (where actif and date_installation < now() - interval '1 day' and statut_finalisation ilike '%planifi%')::int dates_passees,
            count(*) filter (where famille = 'LED' and (donnees_brutes->>$1) ~ '^[0-9.]+$' and (donnees_brutes->>$1)::numeric > $2)::int led_aberrantes,
            count(*) filter (where actif and montant_prime_ht is null)::int sans_prime,
            count(*) filter (where actif and latitude is null)::int sans_coord
     from dossiers`,
    [CHAMPS.primeLedUnitaire, PRIME_LED_MAX],
  );
  if (q.dates_passees) out.push({ type: "Planning", titre: `${q.dates_passees} dossiers « planifiés » avec une date d’installation dépassée`, detail: "La date saisie dans Airtable est passée mais l’installation n’est pas validée : à replanifier ou à valider.", lien: "/planning" });
  if (q.led_aberrantes) out.push({ type: "Données", titre: `${q.led_aberrantes} dossiers LED avec une prime par luminaire aberrante`, detail: `Prime supérieure à ${PRIME_LED_MAX} € par luminaire dans Airtable (formule à corriger). Ces primes sont ignorées dans les calculs.` });
  if (q.sans_prime) out.push({ type: "Données", titre: `${q.sans_prime} dossiers à poser sans prime CEE calculée`, detail: "La prime HT est vide ou négative dans Airtable : la trésorerie et la rentabilité les ignorent.", lien: "/rentabilite" });
  if (q.sans_coord) out.push({ type: "Données", titre: `${q.sans_coord} dossiers sans position sur la carte`, detail: "Adresse de travaux absente ou introuvable : à compléter dans Airtable." });

  const doublons = await requete<{ nom: string; famille: string; n: number }>(
    `select nom_entreprise nom, famille, count(*)::int n from dossiers where actif and nom_entreprise is not null
     group by lower(trim(nom_entreprise)), nom_entreprise, famille, qte_aero, qte_destrat, qte_led having count(*) > 1 order by count(*) desc limit 5`,
  );
  if (doublons.length) out.push({ type: "Données", titre: `${doublons.length} doublon(s) probable(s) dans Airtable`, detail: doublons.map((d) => `${d.nom} (${d.n}×)`).join(", ") + " : mêmes quantités pour le même client, à vérifier avant de commander." });

  const libres = await requete<{ entreprise: string }>(
    `select p.entreprise from poseurs p where p.statut = 'actif'
       and not exists (select 1 from interventions i where i.poseur_id = p.id and i.statut in ('planifiee','demarree') and i.date_debut_prevue <= $1::date + 14)
     order by p.entreprise`,
    [aujourdhui],
  );
  if (libres.length) out.push({ type: "Poseurs", titre: `${libres.length} équipe(s) sans chantier dans les 14 prochains jours`, detail: libres.map((l) => l.entreprise).join(", "), lien: "/planning" });

  const [p] = await requete<{ n: number }>("select count(*)::int n from poseurs where statut = 'actif' and adresse_depart is null");
  if (p.n) out.push({ type: "Poseurs", titre: `${p.n} poseur(s) actif(s) sans adresse de départ`, detail: "Sans adresse, le Cerveau ne peut pas proposer de chantiers proches.", lien: "/poseurs" });

  return out;
}
