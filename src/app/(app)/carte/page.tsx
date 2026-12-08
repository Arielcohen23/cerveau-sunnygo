import Link from "next/link";
import { Badge, Entete, Kpi, Puces } from "@/components/ui";
import { requete } from "@/lib/db";
import { fmtEurosCourt, fmtNombre } from "@/lib/format";
import { LIBELLES_FAMILLES } from "@/lib/poseurs";
import { COULEURS_FAMILLES as LEGENDE } from "@/lib/couleurs";
import { CarteLeaflet, type PointDossier, type PointPoseur } from "./CarteLeaflet";

function quantite(d: { famille: string | null; qte_aero: number | null; qte_destrat: number | null; qte_led: number | null; qte_produit_1: number | null; surface_m2: number | null }): string {
  switch (d.famille) {
    case "AERO": return `${fmtNombre(d.qte_aero)} aéros · ${fmtNombre(d.qte_destrat)} destrats`;
    case "DESTRAT": return `${fmtNombre(d.qte_destrat)} destrats`;
    case "LED": return `${fmtNombre(d.qte_led)} LED`;
    case "VENTILATEUR": return `${fmtNombre(d.qte_produit_1)} ventilateurs`;
    default: return `${fmtNombre(d.surface_m2)} m²`;
  }
}

export default async function Carte({ searchParams }: { searchParams: Promise<{ famille?: string }> }) {
  const { famille } = await searchParams;
  const [lignes, poseurs, zones] = await Promise.all([
    requete<{ airtable_id: string; latitude: number; longitude: number; nom_entreprise: string | null; famille: string; qte_aero: number | null; qte_destrat: number | null; qte_led: number | null; qte_produit_1: number | null; surface_m2: number | null; prime: string | null; planifie: boolean }>(
      `select d.airtable_id, d.latitude, d.longitude, d.nom_entreprise, d.famille, d.qte_aero::float, d.qte_destrat::float, d.qte_led::float,
              d.qte_produit_1::float, d.surface_m2::float, d.montant_prime_ht prime,
              exists (select 1 from interventions i where i.dossier_airtable_id = d.airtable_id and i.type = 'pose' and i.statut <> 'annulee') planifie
       from dossiers d where d.actif and d.latitude is not null and ($1::text is null or d.famille = $1)`,
      [famille ?? null],
    ),
    requete<{ id: string; latitude: number; longitude: number; entreprise: string; familles: string[] | null }>(
      `select id::text, latitude, longitude, entreprise, familles from poseurs
       where statut = 'actif' and latitude is not null and ($1::text is null or $1 = any(familles))`,
      [famille ?? null],
    ),
    requete<{ departement: string; dossiers: number; prime: string; locaux: number; nationaux: number }>(
      `select d.departement, count(*)::int dossiers, coalesce(sum(d.montant_prime_ht),0) prime,
              (select count(*)::int from poseurs p where p.statut = 'actif' and d.departement = any(p.departements)
                 and ($1::text is null or $1 = any(p.familles))) locaux,
              (select count(*)::int from poseurs p where p.statut = 'actif' and coalesce(p.deplacement_national,true) and (p.departements is null or cardinality(p.departements) = 0)
                 and ($1::text is null or $1 = any(p.familles))) nationaux
       from dossiers d where d.actif and d.departement is not null and ($1::text is null or d.famille = $1)
       group by d.departement order by count(*) desc limit 30`,
      [famille ?? null],
    ),
  ]);
  const [total] = await requete<{ n: number; sans: number }>(
    "select count(*)::int n, count(*) filter (where latitude is null)::int sans from dossiers where actif and ($1::text is null or famille = $1)",
    [famille ?? null],
  );

  const points: PointDossier[] = lignes.map((d) => ({
    id: d.airtable_id, lat: d.latitude, lng: d.longitude, client: d.nom_entreprise ?? "Client", famille: d.famille,
    quantite: quantite(d), prime: d.prime ? Number(d.prime) : null, planifie: d.planifie,
  }));
  const pts: PointPoseur[] = poseurs.map((p) => ({
    id: p.id, lat: p.latitude, lng: p.longitude, nom: p.entreprise, familles: (p.familles ?? []).map((f) => LIBELLES_FAMILLES[f] ?? f).join(", "),
  }));
  const sansLocal = zones.filter((z) => z.locaux === 0);

  return (
    <>
      <Entete surTitre="Chantiers signés à poser et poseurs actifs" titre="Carte" />
      <Puces actif={famille ?? null} lien={(v) => (v ? `?famille=${v}` : "/carte")} options={[{ valeur: null, libelle: "Tous" }, ...Object.entries(LIBELLES_FAMILLES).map(([v, l]) => ({ valeur: v, libelle: l }))]} />
      <section className="grille-kpi">
        <Kpi libelle="Chantiers sur la carte" valeur={fmtNombre(points.length)} detail={total.sans ? `${total.sans} sans adresse exploitable` : undefined} />
        <Kpi libelle="Poseurs actifs localisés" valeur={pts.length} />
        <Kpi libelle="Départements sans poseur local" valeur={sansLocal.length} couleur="var(--ambre)" detail="parmi les 30 plus chargés" />
      </section>

      <section className="carte" style={{ padding: 10 }}>
        <CarteLeaflet dossiers={points} poseurs={pts} />
        <div style={{ display: "flex", flexWrap: "wrap", gap: 14, padding: "10px 6px 2px", fontSize: 13, color: "var(--gris)" }}>
          {Object.entries(LEGENDE).map(([f, c]) => (
            <span key={f}><span style={{ display: "inline-block", width: 11, height: 11, borderRadius: "50%", background: c, marginRight: 6, verticalAlign: -1 }} />{LIBELLES_FAMILLES[f]}</span>
          ))}
          <span><span style={{ display: "inline-block", width: 12, height: 12, borderRadius: 3, background: "var(--jaune)", border: "2px solid var(--bleu)", marginRight: 6, verticalAlign: -2 }} />Poseur</span>
          <span>Point pâle : pose déjà planifiée</span>
        </div>
      </section>

      <section className="carte defile" style={{ padding: "18px 8px 4px" }} aria-labelledby="t-zones">
        <h2 id="t-zones" style={{ padding: "0 14px" }}>Zones de chantiers</h2>
        <p className="note" style={{ padding: "0 14px", margin: "4px 0 8px" }}>« Poseurs locaux » : poseurs actifs dont la zone déclarée couvre le département. « Nationaux » : poseurs sans zone déclarée (ils se déplacent partout).</p>
        <table className="tableau" style={{ minWidth: 640 }}>
          <thead><tr><th>Département</th><th className="nombre">Chantiers</th><th className="nombre">Primes HT</th><th className="nombre">Poseurs locaux</th><th className="nombre">Nationaux</th><th></th></tr></thead>
          <tbody>
            {zones.map((z) => (
              <tr key={z.departement}>
                <td style={{ fontWeight: 700 }}><Link href={`/chantiers?dep=${z.departement}${famille ? `&famille=${famille}` : ""}`}>{z.departement}</Link></td>
                <td className="nombre">{z.dossiers}</td>
                <td className="nombre">{fmtEurosCourt(Number(z.prime))}</td>
                <td className="nombre">{z.locaux}</td>
                <td className="nombre">{z.nationaux}</td>
                <td>{z.locaux === 0 && <Badge type="haute">pas de poseur local</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
