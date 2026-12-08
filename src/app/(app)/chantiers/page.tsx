import Link from "next/link";
import { requete } from "@/lib/db";
import { fmtDate, fmtEuros, fmtNombre } from "@/lib/format";

type Ligne = {
  airtable_id: string;
  nom_entreprise: string | null;
  famille: string | null;
  statut_finalisation: string | null;
  ville: string | null;
  departement: string | null;
  qte_aero: string | null;
  qte_destrat: string | null;
  qte_led: string | null;
  qte_produit_1: string | null;
  surface_m2: string | null;
  date_signature: string | null;
  date_installation: string | null;
  montant_prime_ht: string | null;
};

const FAMILLES: Record<string, string> = {
  AERO: "Aéro + destrat",
  DESTRAT: "Destrat",
  LED: "LED",
  VENTILATEUR: "Ventilateurs",
  VMC: "VMC serre",
  THERMITUBE: "Thermitube",
};

function quantite(l: Ligne): string {
  switch (l.famille) {
    case "AERO": return `${fmtNombre(Number(l.qte_aero ?? 0))} aéros · ${fmtNombre(Number(l.qte_destrat ?? 0))} destrats`;
    case "DESTRAT": return `${fmtNombre(Number(l.qte_destrat ?? 0))} destrats`;
    case "LED": return `${fmtNombre(Number(l.qte_led ?? 0))} LED`;
    case "VENTILATEUR": return `${fmtNombre(Number(l.qte_produit_1 ?? 0))} ventilateurs`;
    default: return l.surface_m2 ? `${fmtNombre(Number(l.surface_m2))} m²` : "—";
  }
}

export default async function Chantiers({ searchParams }: { searchParams: Promise<{ famille?: string; dep?: string; q?: string }> }) {
  const { famille, dep, q } = await searchParams;
  const recherche = q?.trim() || null;
  const lignes = await requete<Ligne>(
    `select airtable_id, nom_entreprise, famille, statut_finalisation, ville, departement, qte_aero, qte_destrat, qte_led,
            qte_produit_1, surface_m2, to_char(date_signature,'YYYY-MM-DD') date_signature,
            to_char(date_installation at time zone 'Europe/Paris','YYYY-MM-DD') date_installation, montant_prime_ht
     from dossiers where actif and ($1::text is null or famille = $1) and ($2::text is null or departement = $2)
       and ($3::text is null or nom_entreprise ilike '%' || $3 || '%' or ville ilike '%' || $3 || '%' or code_postal like $3 || '%')
     order by date_installation nulls last, montant_prime_ht desc nulls last`,
    [famille ?? null, dep ?? null, recherche],
  );
  const total = lignes.reduce((s, l) => s + Number(l.montant_prime_ht ?? 0), 0);

  const lien = (f: string | null) => {
    const p = new URLSearchParams();
    if (f) p.set("famille", f);
    if (dep) p.set("dep", dep);
    if (recherche) p.set("q", recherche);
    return p.toString() ? `?${p}` : "/chantiers";
  };
  const puce = (actif: boolean) => ({
    display: "inline-flex", alignItems: "center", height: 36, padding: "0 14px", borderRadius: 999, textDecoration: "none",
    fontFamily: "var(--titre)", fontSize: 13, fontWeight: 600,
    background: actif ? "var(--bleu)" : "#fff", color: actif ? "#fff" : "var(--bleu)", border: `1px solid ${actif ? "var(--bleu)" : "#d3dbee"}`,
  });

  return (
    <>
      <header className="entete">
        <div className="sur-titre">
          Dossiers « Devis signé » non encore validés · cliquez sur un client pour ouvrir sa fiche · {lignes.length} dossiers · {fmtEuros(total)} de primes HT
          {dep && <> · département {dep} (<Link href={lien(famille ?? null).replace(/([?&])dep=\d+&?/, "$1").replace(/[?&]$/, "") || "/chantiers"}>tous</Link>)</>}
        </div>
        <h1>Chantiers</h1>
      </header>

      <nav aria-label="Filtre produit" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <Link href={lien(null)} style={puce(!famille)}>Tous</Link>
        {Object.entries(FAMILLES).map(([c, l]) => (
          <Link key={c} href={lien(c)} style={puce(famille === c)}>{l}</Link>
        ))}
        <form role="search" style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          {famille && <input type="hidden" name="famille" value={famille} />}
          {dep && <input type="hidden" name="dep" value={dep} />}
          <input name="q" type="search" defaultValue={recherche ?? ""} placeholder="Client, ville ou code postal" aria-label="Rechercher un chantier"
            style={{ height: 36, padding: "0 14px", borderRadius: 999, border: "1px solid #d3dbee", minWidth: 240, font: "inherit" }} />
        </form>
      </nav>

      <section className="carte defile" aria-label="Liste des chantiers" style={{ padding: "8px 8px 4px" }}>
        <table className="tableau" style={{ minWidth: 900 }}>
          <thead>
            <tr>
              <th>Client</th>
              <th>Produit</th>
              <th>Lieu</th>
              <th>Quantités</th>
              <th>Statut Airtable</th>
              <th>Signé le</th>
              <th>Installation</th>
              <th className="nombre">Prime HT</th>
            </tr>
          </thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l.airtable_id}>
                <td style={{ fontWeight: 700 }}><Link href={`/chantiers/${l.airtable_id}`} style={{ color: "var(--bleu)" }}>{l.nom_entreprise ?? "—"}</Link></td>
                <td>{FAMILLES[l.famille ?? ""] ?? l.famille}</td>
                <td>
                  {l.ville ?? "—"}
                  {l.departement && <> (<Link href={`?${new URLSearchParams({ ...(famille ? { famille } : {}), dep: l.departement })}`}>{l.departement}</Link>)</>}
                </td>
                <td>{quantite(l)}</td>
                <td>{l.statut_finalisation ?? <span className="note">non renseigné</span>}</td>
                <td>{fmtDate(l.date_signature)}</td>
                <td>{l.date_installation ? fmtDate(l.date_installation) : <span className="badge haute">à planifier</span>}</td>
                <td className="nombre">{fmtEuros(l.montant_prime_ht ? Number(l.montant_prime_ht) : null)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
