"use server";
import { exiger } from "@/lib/acces";
import { analysesDuJour } from "@/lib/analyses";
import { aujourdhuiParis, etatDesStocks } from "@/lib/cerveau";
import { requete } from "@/lib/db";
import { departTresorerie, fluxTresorerie } from "@/lib/fluxTresorerie";
import { pointBas, soldesHebdo } from "@/lib/tresorerie";

/** Photographie compacte des données du Cerveau, donnée à l'assistant comme seule source. */
async function contexte(direction: boolean): Promise<string> {
  const aujourdhui = aujourdhuiParis();
  const [stocks, alertes, carnet, poseurs, commandes, interventions, analyses] = await Promise.all([
    etatDesStocks(aujourdhui),
    requete<{ criticite: string; probleme: string; solution: string | null; responsable: string | null }>(
      "select criticite, probleme, solution, responsable from alertes where statut = 'ouverte' order by case criticite when 'critique' then 0 when 'haute' then 1 else 2 end limit 20",
    ),
    requete<{ famille: string; departement: string; n: number; planifies: number }>(
      `select famille, departement, count(*)::int n,
              count(*) filter (where exists (select 1 from interventions i where i.dossier_airtable_id = d.airtable_id and i.type = 'pose' and i.statut <> 'annulee'))::int planifies
       from dossiers d where actif and famille is not null group by famille, departement order by count(*) desc limit 60`,
    ),
    requete<{ entreprise: string; familles: string[] | null; departements: string[] | null; statut: string; nb_equipes: number }>(
      "select entreprise, familles, departements, statut, nb_equipes from poseurs where statut <> 'indisponible' order by entreprise",
    ),
    requete<{ article: string | null; quantite: string; statut: string; depot: string | null }>(
      `select (select a.libelle from lignes_commande l join references_articles a on a.id = l.article_id where l.commande_id = c.id limit 1) article,
              (select sum(quantite)::text from lignes_commande l where l.commande_id = c.id) quantite, c.statut, to_char(c.date_livraison_depot,'YYYY-MM-DD') depot
       from commandes c where c.statut not in ('recue','annulee')`,
    ),
    requete<{ type: string; client: string | null; debut: string; poseur: string | null; statut: string }>(
      `select i.type::text, d.nom_entreprise client, to_char(i.date_debut_prevue,'YYYY-MM-DD') debut, p.entreprise poseur, i.statut
       from interventions i left join dossiers d on d.airtable_id = i.dossier_airtable_id left join poseurs p on p.id = i.poseur_id
       where i.statut in ('planifiee','demarree') and i.date_debut_prevue <= $1::date + 45 order by i.date_debut_prevue limit 40`,
      [aujourdhui],
    ),
    analysesDuJour(),
  ]);
  const lignes: string[] = [`Date du jour : ${aujourdhui}.`];
  lignes.push("STOCKS ET PROJECTIONS (unités) :");
  for (const s of stocks) {
    lignes.push(`- ${s.libelle} : stock ${s.stockPhysique}, transit ${s.enTransit}, carnet à poser ${s.carnet} ${s.unite} (${s.dossiers} dossiers), ${s.equipes} équipes, délai appro ${s.delaiApproJours} j, lot ${s.tailleLot ?? "—"}, rupture ${s.projection.dateRupture ?? "aucune"}, à commander ${s.projection.quantiteACommander} avant ${s.projection.dateLimiteCommande ?? "—"}, carnet posé en ${s.projection.semainesPourFinir ?? "—"} semaines.`);
  }
  lignes.push("ALERTES OUVERTES :", ...alertes.map((a) => `- [${a.criticite}] ${a.probleme}${a.solution ? ` → ${a.solution}` : ""} (${a.responsable ?? "—"})`));
  lignes.push("CARNET PAR PRODUIT ET DÉPARTEMENT (dossiers / dont pose planifiée) :", carnet.map((c) => `${c.famille} ${c.departement}: ${c.n}/${c.planifies}`).join(" ; "));
  lignes.push("POSEURS :", ...poseurs.map((p) => `- ${p.entreprise} (${p.statut}) : ${(p.familles ?? []).join("/")}, zone ${p.departements?.join(" ") ?? "France entière"}, ${p.nb_equipes} équipe(s)`));
  lignes.push("COMMANDES EN COURS :", ...commandes.map((c) => `- ${c.quantite} × ${c.article} (${c.statut}), dépôt ${c.depot ?? "?"}`));
  lignes.push("INTERVENTIONS À VENIR (45 j) :", ...interventions.map((i) => `- ${i.debut} ${i.type} ${i.client} par ${i.poseur ?? "?"} (${i.statut})`));
  lignes.push("ANALYSES :", ...analyses.map((a) => `- ${a.type} : ${a.titre}. ${a.detail}`));
  if (direction) {
    const depart = await departTresorerie();
    const { flux } = await fluxTresorerie({ achatsRecommandes: false });
    const s = soldesHebdo(depart.montant, aujourdhui, flux.filter((f) => f.categorie !== "cee_attente"), 26);
    const bas = pointBas(s);
    lignes.push(`TRÉSORERIE : départ ${depart.montant} € au ${depart.date} ; point bas ${bas?.solde ?? "?"} € semaine du ${bas?.debut ?? "?"} (primes CEE estimées incluses, primes posées en attente exclues).`);
  }
  return lignes.join("\n").slice(0, 60000);
}

export async function poserQuestion(question: string): Promise<{ ok: boolean; reponse: string }> {
  try {
    const moi = await exiger(["direction", "technique", "admin"]);
    const q = question.trim().slice(0, 1000);
    if (!q) return { ok: false, reponse: "Posez une question." };
    const cle = process.env.ANTHROPIC_API_KEY;
    if (!cle) return { ok: false, reponse: "L’assistant n’est pas encore activé : il faut ajouter la clé ANTHROPIC_API_KEY dans Vercel." };
    const donnees = await contexte(moi.role === "direction");
    const rep = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": cle, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
        max_tokens: 1200,
        system:
          "Tu es l'assistant du Cerveau SunnyGo (rénovation énergétique, primes CEE). Réponds en français, de façon brève et concrète, " +
          "uniquement à partir des DONNÉES fournies. Si une information manque, dis-le clairement au lieu de supposer. " +
          "Propose des actions, mais rappelle que tu n'exécutes rien : aucune commande, aucun paiement ni aucune modification sans validation humaine. " +
          "Termine par une ligne « Sources : » listant les rubriques utilisées.",
        messages: [{ role: "user", content: `DONNÉES :\n${donnees}\n\nQUESTION : ${q}` }],
      }),
      cache: "no-store",
    });
    if (!rep.ok) return { ok: false, reponse: `L’assistant est indisponible (${rep.status}).` };
    const j = (await rep.json()) as { content?: { type: string; text?: string }[] };
    const texte = (j.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("\n").trim();
    await requete("insert into journal (qui, action, objet_type, apres) values ($1,'question_assistant','assistant',$2)", [moi.id === "dev" ? null : moi.id, JSON.stringify({ question: q })]);
    return { ok: true, reponse: texte || "Pas de réponse." };
  } catch (e) {
    return { ok: false, reponse: e instanceof Error ? e.message : String(e) };
  }
}
