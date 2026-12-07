"use server";
import { revalidatePath } from "next/cache";
import { erreur, exiger, idJournal, type Retour } from "@/lib/acces";
import { ecrireDansAirtable } from "@/lib/airtable/ecriture";
import { recalculerAlertes } from "@/lib/cerveau";

async function rafraichirAlertes() {
  try {
    await recalculerAlertes();
  } catch {
    // les alertes seront recalculées à la prochaine synchro
  }
}
import { requete } from "@/lib/db";
import { chevauche, dateFin, DUREE_VT, dureePose, lignesBon, type QuantitesDossier } from "@/lib/planning";

type TypeInterv = "vt" | "pose" | "sav";
type Dossier = QuantitesDossier & { airtable_id: string; nom_entreprise: string | null; type_entreprise: string | null };

async function lireDossier(id: string): Promise<Dossier> {
  const [d] = await requete<Dossier>(
    `select airtable_id, nom_entreprise, famille, type_entreprise, qte_aero::float, qte_destrat::float, qte_led::float,
            qte_produit_1::float, surface_m2::float from dossiers where airtable_id = $1`,
    [id],
  );
  if (!d) throw new Error("Dossier introuvable.");
  return d;
}

/** Conflits : autre intervention ou indisponibilité du poseur sur la même période. */
async function conflits(poseurId: string, debut: string, fin: string, sauf?: string): Promise<string[]> {
  const autres = await requete<{ id: string; debut: string; fin: string; client: string | null }>(
    `select i.id::text, to_char(i.date_debut_prevue,'YYYY-MM-DD') debut, to_char(coalesce(i.date_fin_prevue, i.date_debut_prevue),'YYYY-MM-DD') fin, d.nom_entreprise client
     from interventions i left join dossiers d on d.airtable_id = i.dossier_airtable_id
     where i.poseur_id = $1 and i.statut in ('planifiee','demarree') and ($2::uuid is null or i.id <> $2::uuid)`,
    [poseurId, sauf ?? null],
  );
  const indispo = await requete<{ du: string; au: string }>(
    "select to_char(du,'YYYY-MM-DD') du, to_char(au,'YYYY-MM-DD') au from indisponibilites_poseurs where poseur_id = $1",
    [poseurId],
  );
  return [
    ...autres.filter((a) => chevauche({ debut, fin }, a)).map((a) => `déjà sur ${a.client ?? "un autre chantier"} du ${a.debut} au ${a.fin}`),
    ...indispo.filter((x) => chevauche({ debut, fin }, { debut: x.du, fin: x.au })).map((x) => `indisponible du ${x.du} au ${x.au}`),
  ];
}

/** Date du planning → valeur Airtable (8 h, heure de Paris). */
function dateAirtable(jour: string): string {
  return `${jour}T08:00:00+01:00`;
}

export async function planifier(dossierId: string, _: Retour | null, form: FormData): Promise<Retour> {
  try {
    const moi = await exiger(["direction", "technique"]);
    const type = String(form.get("type")) as TypeInterv;
    const poseurId = String(form.get("poseur_id") ?? "");
    const debut = String(form.get("date_debut") ?? "");
    const nacelle = form.get("nacelle") === "on";
    if (!["vt", "pose", "sav"].includes(type)) throw new Error("Type d'intervention inconnu.");
    if (!/^[0-9a-f-]{36}$/.test(poseurId)) throw new Error("Choisissez un poseur.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(debut)) throw new Error("Choisissez une date de début.");

    const d = await lireDossier(dossierId);
    const duree = type === "pose" ? dureePose(d) : DUREE_VT;
    const fin = dateFin(debut, duree);
    const pb = await conflits(poseurId, debut, fin);

    const [i] = await requete<{ id: string }>(
      `insert into interventions (dossier_airtable_id, type, poseur_id, date_debut_prevue, date_fin_prevue, duree_jours_calculee,
         statut, nacelle_necessaire, libelle, notes)
       values ($1,$2,$3,$4,$5,$6,'planifiee',$7,$8,$9) returning id::text`,
      [dossierId, type, poseurId, debut, fin, duree, nacelle, d.nom_entreprise, String(form.get("notes") ?? "") || null],
    );
    await requete("insert into journal (qui, action, objet_type, objet_id, apres) values ($1,'planification','intervention',$2,$3)", [idJournal(moi), i.id, JSON.stringify({ type, poseurId, debut, fin })]);

    // Report automatique dans Airtable (décision du 05/12/2026)
    const ecrit = await ecrireDansAirtable(
      dossierId,
      type === "vt" ? { dateVt: dateAirtable(debut) } : type === "pose" ? { dateInstallation: dateAirtable(debut), statutFinalisation: "Installation planifié" } : {},
      idJournal(moi),
      `planification_${type}`,
    );
    if (ecrit.ok) await requete("update interventions set ecrit_airtable_le = now() where id = $1", [i.id]);

    await rafraichirAlertes();
    revalidatePath("/planning");
    return {
      ok: true,
      message: `Planifié du ${debut} au ${fin} (${duree} j).` + (pb.length ? ` Attention : poseur ${pb.join(" ; ")}.` : "") + (ecrit.ok ? " Airtable mis à jour." : ` Airtable non mis à jour (${ecrit.message}).`),
    };
  } catch (e) {
    return erreur(e);
  }
}

export async function deplacer(id: string, _: Retour | null, form: FormData): Promise<Retour> {
  try {
    const moi = await exiger(["direction", "technique"]);
    const debut = String(form.get("date_debut") ?? "");
    const poseurId = String(form.get("poseur_id") ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(debut)) throw new Error("Date invalide.");
    const [i] = await requete<{ type: TypeInterv; dossier: string; duree: number; poseur_id: string }>(
      "select type::text, dossier_airtable_id dossier, coalesce(duree_jours_calculee,1)::float duree, poseur_id::text from interventions where id = $1",
      [id],
    );
    if (!i) throw new Error("Intervention introuvable.");
    const poseur = /^[0-9a-f-]{36}$/.test(poseurId) ? poseurId : i.poseur_id;
    const fin = dateFin(debut, i.duree);
    const pb = await conflits(poseur, debut, fin, id);
    await requete("update interventions set date_debut_prevue = $2, date_fin_prevue = $3, poseur_id = $4 where id = $1", [id, debut, fin, poseur]);
    await requete("insert into journal (qui, action, objet_type, objet_id, apres) values ($1,'deplacement','intervention',$2,$3)", [idJournal(moi), id, JSON.stringify({ debut, fin, poseur })]);
    const ecrit = await ecrireDansAirtable(i.dossier, i.type === "vt" ? { dateVt: dateAirtable(debut) } : i.type === "pose" ? { dateInstallation: dateAirtable(debut) } : {}, idJournal(moi), "deplacement");
    await rafraichirAlertes();
    revalidatePath("/planning");
    return { ok: true, message: `Déplacé au ${debut}.` + (pb.length ? ` Attention : ${pb.join(" ; ")}.` : "") + (ecrit.ok ? " Airtable mis à jour." : "") };
  } catch (e) {
    return erreur(e);
  }
}

const CHAMPS_J7 = ["destrats_commandes", "materiel_elec_commande", "nacelle_reservee"] as const;

export async function basculerJ7(id: string, champ: (typeof CHAMPS_J7)[number], valeur: boolean): Promise<Retour> {
  try {
    const moi = await exiger(["direction", "technique"]);
    if (!CHAMPS_J7.includes(champ)) throw new Error("Contrôle inconnu.");
    await requete(`update interventions set ${champ} = $2 where id = $1`, [id, valeur]);
    await requete("insert into journal (qui, action, objet_type, objet_id, apres) values ($1,'controle_j7','intervention',$2,$3)", [idJournal(moi), id, JSON.stringify({ [champ]: valeur })]);
    await rafraichirAlertes();
    revalidatePath("/planning");
    return { ok: true, message: "Enregistré." };
  } catch (e) {
    return erreur(e);
  }
}

export async function changerStatut(id: string, statut: "demarree" | "terminee" | "validee" | "annulee" | "planifiee"): Promise<Retour> {
  try {
    const moi = await exiger(["direction", "technique"]);
    const [i] = await requete<{ type: string; dossier: string }>("select type::text, dossier_airtable_id dossier from interventions where id = $1", [id]);
    if (!i) throw new Error("Intervention introuvable.");
    await requete(
      `update interventions set statut = $2,
         demarre_le = case when $2 = 'demarree' and demarre_le is null then now() else demarre_le end,
         termine_le = case when $2 in ('terminee','validee') and termine_le is null then now() else termine_le end
       where id = $1`,
      [id, statut],
    );
    await requete("insert into journal (qui, action, objet_type, objet_id, apres) values ($1,'statut_intervention','intervention',$2,$3)", [idJournal(moi), id, JSON.stringify({ statut })]);
    let note = "";
    if (statut === "validee" && i.type === "pose") {
      const r = await ecrireDansAirtable(i.dossier, { statutFinalisation: "Installation validé" }, idJournal(moi), "validation_pose");
      note = r.ok ? " Airtable : « Installation validé »." : ` Airtable non mis à jour (${r.message}).`;
    }
    await rafraichirAlertes();
    revalidatePath("/planning");
    return { ok: true, message: `Statut : ${statut}.${note}` };
  } catch (e) {
    return erreur(e);
  }
}

export async function creerBon(id: string): Promise<Retour> {
  try {
    const moi = await exiger(["direction", "technique"]);
    const [i] = await requete<{ type: TypeInterv; dossier: string; poseur_id: string | null }>(
      "select type::text, dossier_airtable_id dossier, poseur_id::text from interventions where id = $1",
      [id],
    );
    if (!i?.poseur_id) throw new Error("Affectez d'abord un poseur.");
    const existe = await requete("select 1 from bons_commande where intervention_id = $1 and statut <> 'refuse'", [id]);
    if (existe.length) throw new Error("Un bon de commande existe déjà pour cette intervention.");
    const d = await lireDossier(i.dossier);
    const grille = await requete<{ libelle: string; prix_ht: string }>(
      "select distinct on (libelle) libelle, prix_ht from tarifs_poseurs where poseur_id = $1 or poseur_id is null order by libelle, poseur_id nulls last",
      [i.poseur_id],
    );
    const lignes = lignesBon(i.type, d, (l) => {
      const t = grille.find((g) => g.libelle === l);
      return t ? Number(t.prix_ht) : null;
    });
    if (lignes.length === 0) throw new Error("Aucune ligne tarifaire ne correspond à ce dossier.");
    const montant = lignes.reduce((s, l) => s + l.quantite * l.prix_unitaire, 0);
    const [b] = await requete<{ numero: string }>(
      `insert into bons_commande (numero, intervention_id, poseur_id, dossier_airtable_id, lignes, montant_ht)
       values (prochain_numero('BC'), $1, $2, $3, $4, $5) returning numero`,
      [id, i.poseur_id, i.dossier, JSON.stringify(lignes), montant],
    );
    await requete("insert into journal (qui, action, objet_type, objet_id, apres) values ($1,'creation_bon','intervention',$2,$3)", [idJournal(moi), id, JSON.stringify({ numero: b.numero, montant })]);
    await rafraichirAlertes();
    revalidatePath("/planning");
    revalidatePath("/contrats");
    return { ok: true, message: `Bon ${b.numero} créé (${montant.toLocaleString("fr-FR")} € HT).` };
  } catch (e) {
    return erreur(e);
  }
}
