"use server";
import { revalidatePath } from "next/cache";
import { erreur, exiger, idJournal, type Retour } from "@/lib/acces";
import { recalculerAlertes } from "@/lib/cerveau";
import { requete, transaction } from "@/lib/db";
import { ajouterJours } from "@/lib/mrp/projection";

const STATUTS = ["a_commander", "commandee", "en_fabrication", "expediee", "en_transit", "recue", "annulee"];
const date = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "");
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};

async function journal(qui: string | null, action: string, id: string, apres: unknown) {
  await requete("insert into journal (qui, action, objet_type, objet_id, apres) values ($1,$2,'commande',$3,$4)", [qui, action, id, JSON.stringify(apres)]);
}

async function alertesAJour() {
  try {
    await recalculerAlertes();
  } catch {
    // recalcul à la prochaine synchro
  }
}

/** Enregistre une commande fournisseur (rien n'est envoyé ni payé : simple suivi). */
export async function creerCommande(_: Retour | null, form: FormData): Promise<Retour> {
  try {
    const moi = await exiger(["direction", "technique"]);
    const articleId = String(form.get("article_id") ?? "");
    const quantite = Number(form.get("quantite"));
    const prix = form.get("prix_unitaire") ? Number(String(form.get("prix_unitaire")).replace(",", ".")) : null;
    const dateCommande = date(form.get("date_commande")) ?? new Date().toISOString().slice(0, 10);
    if (!/^[0-9a-f-]{36}$/.test(articleId)) throw new Error("Choisissez un article.");
    if (!Number.isFinite(quantite) || quantite <= 0) throw new Error("Quantité invalide.");
    const [a] = await requete<{ fournisseur_id: string | null; devise: string; fab: number; transport: number; douane: number; prix: string | null; code: string }>(
      `select fournisseur_id::text, devise, coalesce(delai_fabrication_j,0) fab, coalesce(delai_transport_j,0) transport,
              coalesce(delai_douane_j,0) douane, prix_achat prix, code from references_articles where id = $1`,
      [articleId],
    );
    if (!a) throw new Error("Article introuvable.");
    const pu = prix ?? (a.prix ? Number(a.prix) : null);
    const finFab = ajouterJours(dateCommande, a.fab);
    const arrivee = ajouterJours(finFab, a.transport);
    const depot = ajouterJours(arrivee, a.douane);
    const [taux] = await requete<{ valeur: string }>("select valeur::text from parametres where cle = 'taux_usd_eur'");

    const id = await transaction(async (db) => {
      const { rows } = await db.query<{ id: string }>(
        `insert into commandes (numero, fournisseur_id, devise, taux_change, mode_transport, statut, date_commande,
           date_fin_fabrication, date_expedition_prevue, date_arrivee_prevue, date_livraison_depot, notes)
         values ($1,$2,$3,$4,$5,'commandee',$6,$7,$7,$8,$9,$10) returning id::text`,
        [String(form.get("numero") ?? "") || `${a.code}-${dateCommande}`, a.fournisseur_id, a.devise, a.devise === "USD" ? Number(taux?.valeur ?? 0.86) : null,
          String(form.get("mode_transport") ?? "") || null, dateCommande, finFab, arrivee, depot, String(form.get("notes") ?? "") || null],
      );
      await db.query("insert into lignes_commande (commande_id, article_id, quantite, prix_unitaire) values ($1,$2,$3,$4)", [rows[0].id, articleId, quantite, pu]);
      if (form.get("echeancier") === "on" && pu) {
        const total = Math.round(quantite * pu * 100) / 100;
        await db.query(
          `insert into echeances (commande_id, type, montant, devise, date_due, responsable) values
             ($1,'acompte',$2,$4,$5,'Andy'), ($1,'solde',$3,$4,$6,'Andy')`,
          [rows[0].id, Math.round(total * 0.3 * 100) / 100, Math.round(total * 0.7 * 100) / 100, a.devise, dateCommande, finFab],
        );
      }
      return rows[0].id;
    });
    await journal(idJournal(moi), "creation_commande", id, { articleId, quantite, pu });
    await alertesAJour();
    revalidatePath("/commandes");
    return { ok: true, message: `Commande enregistrée. Arrivée au dépôt estimée le ${depot}.` };
  } catch (e) {
    return erreur(e);
  }
}

export async function modifierJalons(id: string, _: Retour | null, form: FormData): Promise<Retour> {
  try {
    const moi = await exiger(["direction", "technique"]);
    const statut = String(form.get("statut") ?? "");
    if (!STATUTS.includes(statut)) throw new Error("Statut inconnu.");
    const v = {
      statut,
      date_commande: date(form.get("date_commande")),
      date_fin_fabrication: date(form.get("date_fin_fabrication")),
      date_expedition_reelle: date(form.get("date_expedition_reelle")),
      date_arrivee_prevue: date(form.get("date_arrivee_prevue")),
      date_livraison_depot: date(form.get("date_livraison_depot")),
      date_confirmee: form.get("date_confirmee") === "on",
    };
    await requete(
      `update commandes set statut=$2, date_commande=$3, date_fin_fabrication=$4, date_expedition_reelle=$5,
         date_arrivee_prevue=$6, date_livraison_depot=$7, date_confirmee=$8 where id = $1`,
      [id, v.statut, v.date_commande, v.date_fin_fabrication, v.date_expedition_reelle, v.date_arrivee_prevue, v.date_livraison_depot, v.date_confirmee],
    );
    await journal(idJournal(moi), "jalons_commande", id, v);
    await alertesAJour();
    revalidatePath("/commandes");
    return { ok: true, message: "Commande mise à jour." };
  } catch (e) {
    return erreur(e);
  }
}

/** Réception au dépôt : crée l'entrée de stock et clôt la commande. */
export async function receptionner(id: string, _: Retour | null, form: FormData): Promise<Retour> {
  try {
    const moi = await exiger(["direction", "technique"]);
    const lieu = String(form.get("lieu_id") ?? "");
    const recu = Number(form.get("quantite"));
    if (!Number.isFinite(recu) || recu <= 0) throw new Error("Quantité reçue invalide.");
    const [l] = await requete<{ article_id: string; quantite: string }>("select article_id::text, quantite from lignes_commande where commande_id = $1 limit 1", [id]);
    if (!l) throw new Error("Commande sans article.");
    await transaction(async (db) => {
      await db.query(
        `insert into mouvements_stock (article_id, lieu_id, type, quantite, commande_id, commentaire)
         values ($1, $2, 'reception', $3, $4, $5)`,
        [l.article_id, /^[0-9a-f-]{36}$/.test(lieu) ? lieu : null, recu, id, recu < Number(l.quantite) ? `Réception partielle (${recu} / ${l.quantite})` : null],
      );
      await db.query("update commandes set statut = 'recue', date_arrivee_reelle = current_date, date_livraison_depot = coalesce(date_livraison_depot, current_date) where id = $1", [id]);
    });
    await journal(idJournal(moi), "reception_commande", id, { recu, lieu });
    await alertesAJour();
    revalidatePath("/commandes");
    revalidatePath("/stocks");
    return { ok: true, message: `${recu} unités entrées en stock.` };
  } catch (e) {
    return erreur(e);
  }
}

export async function marquerPayee(echeanceId: string, payee: boolean): Promise<Retour> {
  try {
    const moi = await exiger(["direction"]);
    await requete("update echeances set date_payee = case when $2 then current_date else null end where id = $1", [echeanceId, payee]);
    await requete("insert into journal (qui, action, objet_type, objet_id, apres) values ($1,'paiement_echeance','echeance',$2,$3)", [idJournal(moi), echeanceId, JSON.stringify({ payee })]);
    revalidatePath("/commandes");
    revalidatePath("/tresorerie");
    return { ok: true, message: "Enregistré." };
  } catch (e) {
    return erreur(e);
  }
}

export async function ajouterEcheance(commandeId: string, _: Retour | null, form: FormData): Promise<Retour> {
  try {
    const moi = await exiger(["direction"]);
    const type = String(form.get("type") ?? "");
    const montant = Number(String(form.get("montant") ?? "").replace(/\s/g, "").replace(",", "."));
    const devise = form.get("devise") === "USD" ? "USD" : "EUR";
    if (!["acompte", "solde", "transport", "douane", "autre"].includes(type)) throw new Error("Type d'échéance inconnu.");
    if (!Number.isFinite(montant) || montant <= 0) throw new Error("Montant invalide.");
    await requete("insert into echeances (commande_id, type, montant, devise, date_due, responsable) values ($1,$2,$3,$4,$5,'Andy')", [commandeId, type, montant, devise, date(form.get("date_due"))]);
    await journal(idJournal(moi), "ajout_echeance", commandeId, { type, montant, devise });
    revalidatePath("/commandes");
    return { ok: true, message: "Échéance ajoutée." };
  } catch (e) {
    return erreur(e);
  }
}
