import type { ClientBase } from "pg";

/**
 * Géolocalisation des dossiers sans coordonnées, via le service de géocodage de l'IGN (Géoplateforme),
 * qui a repris l'API Adresse de la Base Adresse Nationale. Gratuit, sans clé.
 * Un seul envoi groupé (fichier CSV) pour tous les dossiers, puis une seule mise à jour en base.
 * Les coordonnées sont stockées dans la base du Cerveau uniquement (rien n'est écrit dans Airtable).
 */
const URL_CSV = "https://data.geopf.fr/geocodage/search/csv";
const SCORE_MIN = 0.4;

function cellule(v: string | null): string {
  const t = (v ?? "").replace(/[\r\n]+/g, " ").trim();
  return `"${t.replace(/"/g, '""')}"`;
}

/** Découpe une ligne CSV en respectant les guillemets. */
export function lireLigneCsv(ligne: string): string[] {
  const out: string[] = [];
  let cur = "";
  let guillemets = false;
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i];
    if (guillemets) {
      if (c === '"' && ligne[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') guillemets = false;
      else cur += c;
    } else if (c === '"') guillemets = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

export async function geocoderDossiers(db: Pick<ClientBase, "query">, limite = 1000): Promise<number> {
  const { rows } = await db.query<{ airtable_id: string; adresse_travaux: string | null; code_postal: string | null; ville: string | null }>(
    `select airtable_id, adresse_travaux, code_postal, ville from dossiers
     where actif and latitude is null and (adresse_travaux is not null or ville is not null)
     limit $1`,
    [limite],
  );
  if (rows.length === 0) return 0;

  const csv = ["id,adresse,cp,ville", ...rows.map((d) =>
    [cellule(d.airtable_id), cellule(d.adresse_travaux), cellule((d.code_postal ?? "").replace(/\D/g, "").slice(0, 5)), cellule(d.ville)].join(","),
  )].join("\n");

  const form = new FormData();
  form.append("data", new Blob([csv], { type: "text/csv" }), "dossiers.csv");
  form.append("columns", "adresse");
  form.append("columns", "ville");
  form.append("postcode", "cp");

  const rep = await fetch(URL_CSV, { method: "POST", body: form, cache: "no-store" });
  if (!rep.ok) throw new Error(`Géocodage ${rep.status}`);
  const lignes = (await rep.text()).split(/\r?\n/).filter(Boolean);
  const entete = lireLigneCsv(lignes[0]);
  const iId = entete.indexOf("id");
  const iLat = entete.indexOf("latitude");
  const iLng = entete.indexOf("longitude");
  const iScore = entete.indexOf("result_score");
  if (iId < 0 || iLat < 0 || iLng < 0) throw new Error("Réponse de géocodage inattendue");

  const ids: string[] = [];
  const lats: number[] = [];
  const lngs: number[] = [];
  for (const l of lignes.slice(1)) {
    const c = lireLigneCsv(l);
    const lat = Number(c[iLat]);
    const lng = Number(c[iLng]);
    const score = iScore >= 0 ? Number(c[iScore]) : 1;
    if (!c[iLat] || !Number.isFinite(lat) || !Number.isFinite(lng) || score < SCORE_MIN) continue;
    ids.push(c[iId]);
    lats.push(lat);
    lngs.push(lng);
  }
  if (ids.length === 0) return 0;
  await db.query(
    `update dossiers d set latitude = v.lat, longitude = v.lng
     from unnest($1::text[], $2::float8[], $3::float8[]) as v(id, lat, lng)
     where d.airtable_id = v.id and d.latitude is null`,
    [ids, lats, lngs],
  );
  return ids.length;
}
