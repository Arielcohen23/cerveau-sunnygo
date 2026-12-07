"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { erreur, exiger, idJournal, type Retour } from "@/lib/acces";
import { requete } from "@/lib/db";
import { TYPES_PIECES } from "@/lib/poseurs";
import { autorisationDepot, lienTemporaire } from "@/lib/stockage";

const FAMILLES = ["AERO", "DESTRAT", "LED", "VENTILATEUR", "VMC", "THERMITUBE"];
const STATUTS = ["actif", "recrutement", "indisponible"];
const FORMES = ["societe", "ei", "micro", ""];

function lireFiche(form: FormData) {
  const texte = (k: string) => {
    const v = String(form.get(k) ?? "").trim();
    return v === "" ? null : v;
  };
  const departements = (texte("departements") ?? "").match(/\b(\d{2}|2A|2B)\b/gi) ?? [];
  const familles = FAMILLES.filter((f) => form.get(`famille_${f}`) === "on");
  const statut = String(form.get("statut") ?? "actif");
  const forme = String(form.get("forme_juridique") ?? "");
  const equipes = Math.max(1, Math.min(20, Number(form.get("nb_equipes") ?? 1) || 1));
  if (!texte("entreprise")) throw new Error("Indiquez le nom de l'entreprise.");
  if (!STATUTS.includes(statut)) throw new Error("Statut inconnu.");
  if (!FORMES.includes(forme)) throw new Error("Forme juridique inconnue.");
  const siren = texte("siren")?.replace(/\s/g, "") ?? null;
  if (siren && !/^\d{9}(\d{5})?$/.test(siren)) throw new Error("SIREN : 9 chiffres (ou SIRET : 14 chiffres).");
  return {
    entreprise: texte("entreprise")!,
    contact: texte("contact"),
    telephone: texte("telephone"),
    email: texte("email"),
    adresse_depart: texte("adresse_depart"),
    departements: departements.length ? departements.map((d) => d.toUpperCase()) : null,
    deplacement_national: departements.length === 0,
    familles,
    nb_equipes: equipes,
    statut,
    siren,
    forme_juridique: forme || null,
    notes: texte("notes"),
  };
}

export async function creerPoseur(_: Retour | null, form: FormData): Promise<Retour> {
  let id: string;
  try {
    const moi = await exiger(["direction", "technique"]);
    const f = lireFiche(form);
    const [r] = await requete<{ id: string }>(
      `insert into poseurs (entreprise, contact, telephone, email, adresse_depart, departements, deplacement_national,
         familles, nb_equipes, statut, siren, forme_juridique, notes)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id::text`,
      [f.entreprise, f.contact, f.telephone, f.email, f.adresse_depart, f.departements, f.deplacement_national,
        f.familles, f.nb_equipes, f.statut, f.siren, f.forme_juridique, f.notes],
    );
    id = r.id;
    await requete("insert into journal (qui, action, objet_type, objet_id, apres) values ($1,'creation_poseur','poseur',$2,$3)", [idJournal(moi), id, JSON.stringify(f)]);
  } catch (e) {
    return erreur(e);
  }
  redirect(`/poseurs/${id}`);
}

export async function modifierPoseur(id: string, _: Retour | null, form: FormData): Promise<Retour> {
  try {
    const moi = await exiger(["direction", "technique"]);
    const f = lireFiche(form);
    const [avant] = await requete("select * from poseurs where id = $1", [id]);
    await requete(
      `update poseurs set entreprise=$2, contact=$3, telephone=$4, email=$5, adresse_depart=$6, departements=$7,
         deplacement_national=$8, familles=$9, nb_equipes=$10, statut=$11, siren=$12, forme_juridique=$13, notes=$14,
         latitude = case when adresse_depart is distinct from $6 then null else latitude end,
         longitude = case when adresse_depart is distinct from $6 then null else longitude end
       where id = $1`,
      [id, f.entreprise, f.contact, f.telephone, f.email, f.adresse_depart, f.departements, f.deplacement_national,
        f.familles, f.nb_equipes, f.statut, f.siren, f.forme_juridique, f.notes],
    );
    await requete("insert into journal (qui, action, objet_type, objet_id, avant, apres) values ($1,'modification_poseur','poseur',$2,$3,$4)", [idJournal(moi), id, JSON.stringify(avant), JSON.stringify(f)]);
    await geolocaliserPoseur(id);
    revalidatePath("/poseurs");
    return { ok: true, message: "Fiche enregistrée." };
  } catch (e) {
    return erreur(e);
  }
}

/** Position de départ du poseur (pour la carte et les distances), via le géocodage IGN. */
async function geolocaliserPoseur(id: string) {
  const [p] = await requete<{ adresse_depart: string | null; latitude: number | null }>("select adresse_depart, latitude from poseurs where id = $1", [id]);
  if (!p?.adresse_depart || p.latitude !== null) return;
  try {
    const rep = await fetch(`https://data.geopf.fr/geocodage/search?${new URLSearchParams({ q: p.adresse_depart, limit: "1" })}`, { cache: "no-store" });
    const j = (await rep.json()) as { features?: { geometry: { coordinates: [number, number] }; properties: { score: number } }[] };
    const f = j.features?.[0];
    if (f && f.properties.score >= 0.4) {
      await requete("update poseurs set longitude = $2, latitude = $3 where id = $1", [id, f.geometry.coordinates[0], f.geometry.coordinates[1]]);
    }
  } catch {
    // sans conséquence : la carte n'affichera pas ce poseur
  }
}

export async function enregistrerDatesPiece(poseurId: string, type: string, _: Retour | null, form: FormData): Promise<Retour> {
  try {
    const moi = await exiger(["direction", "technique", "admin"]);
    if (!TYPES_PIECES[type]) throw new Error("Type de pièce inconnu.");
    const d = (k: string) => (String(form.get(k) ?? "") || null);
    await requete(
      `insert into pieces_poseurs (poseur_id, type, date_document, date_validite) values ($1,$2,$3,$4)
       on conflict (poseur_id, type) do update set date_document = excluded.date_document, date_validite = excluded.date_validite`,
      [poseurId, type, d("date_document"), d("date_validite")],
    );
    await requete("insert into journal (qui, action, objet_type, objet_id, apres) values ($1,'piece_poseur','poseur',$2,$3)", [idJournal(moi), poseurId, JSON.stringify({ type, date_document: d("date_document"), date_validite: d("date_validite") })]);
    revalidatePath(`/poseurs/${poseurId}`);
    return { ok: true, message: "Dates enregistrées." };
  } catch (e) {
    return erreur(e);
  }
}

export async function preparerDepotPiece(poseurId: string, type: string, nom: string) {
  try {
    await exiger(["direction", "technique", "admin"]);
    return await autorisationDepot(`poseurs/${poseurId}/${type}`, nom);
  } catch (e) {
    return { erreur: e instanceof Error ? e.message : String(e) };
  }
}

export async function enregistrerFichierPiece(poseurId: string, type: string, chemin: string): Promise<Retour> {
  try {
    await exiger(["direction", "technique", "admin"]);
    if (!chemin.startsWith(`poseurs/${poseurId}/${type}/`)) throw new Error("Chemin de fichier invalide.");
    await requete(
      `insert into pieces_poseurs (poseur_id, type, fichier) values ($1,$2,$3)
       on conflict (poseur_id, type) do update set fichier = excluded.fichier, depose_le = now()`,
      [poseurId, type, chemin],
    );
    revalidatePath(`/poseurs/${poseurId}`);
    return { ok: true, message: "Fichier enregistré." };
  } catch (e) {
    return erreur(e);
  }
}

export async function ouvrirPiece(poseurId: string, type: string): Promise<string | null> {
  await exiger(["direction", "technique", "admin"]);
  const [p] = await requete<{ fichier: string | null }>("select fichier from pieces_poseurs where poseur_id = $1 and type = $2", [poseurId, type]);
  return p?.fichier ? lienTemporaire(p.fichier) : null;
}
