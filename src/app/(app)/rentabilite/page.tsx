import { Badge, Entete, Kpi, Puces } from "@/components/ui";
import { requete } from "@/lib/db";
import { fmtEuros, fmtEurosCourt } from "@/lib/format";
import { LIBELLES_FAMILLES } from "@/lib/poseurs";
import { coutTotal, postesCout, type Couts, type DossierCout } from "@/lib/rentabilite";
import { utilisateurCourant } from "@/lib/supabase/server";

type Ligne = DossierCout & { airtable_id: string; client: string | null; ville: string | null; prime: number | null; bon: number | null };

export default async function Rentabilite({ searchParams }: { searchParams: Promise<{ famille?: string; vue?: string }> }) {
  const { famille, vue } = await searchParams;
  const moi = await utilisateurCourant();
  if (moi?.role !== "direction") return <Entete titre="Rentabilité" surTitre="Page réservée à la direction." />;

  const [[pc], [pt], lignes] = await Promise.all([
    requete<{ valeur: Couts }>("select valeur from parametres where cle = 'couts'"),
    requete<{ v: string }>("select valeur::text v from parametres where cle = 'taux_usd_eur'"),
    requete<Ligne>(
      `select d.airtable_id, d.nom_entreprise client, d.ville, d.famille, d.type_entreprise, d.qte_aero::float, d.qte_destrat::float, d.qte_led::float,
              d.qte_produit_1::float, d.surface_m2::float, d.montant_prime_ht::float prime,
              (select sum(b.montant_ht)::float from bons_commande b where b.dossier_airtable_id = d.airtable_id and b.statut <> 'refuse') bon
       from dossiers d where d.actif and ($1::text is null or d.famille = $1)`,
      [famille ?? null],
    ),
  ]);
  const couts = pc?.valeur;
  if (!couts) return <Entete titre="Rentabilité" surTitre="Coûts de référence absents : la migration 0005 n’a pas encore été appliquée." />;
  const taux = Number(pt?.v ?? 0.86);

  const calc = lignes.map((l) => {
    const postes = postesCout(l, couts, taux);
    const { total, complet } = coutTotal(postes);
    const marge = l.prime !== null ? l.prime - total : null;
    return { ...l, postes, cout: total, complet, marge, taux: l.prime ? (marge ?? 0) / l.prime : null };
  });
  const parFamille = Object.keys(LIBELLES_FAMILLES).map((f) => {
    const x = calc.filter((c) => c.famille === f);
    const prime = x.reduce((s, c) => s + (c.prime ?? 0), 0);
    const cout = x.reduce((s, c) => s + c.cout, 0);
    return { f, n: x.length, prime, cout, marge: prime - cout, incomplet: x.filter((c) => !c.complet).length, sansPrime: x.filter((c) => c.prime === null).length };
  }).filter((x) => x.n > 0);
  const totPrime = parFamille.reduce((s, x) => s + x.prime, 0);
  const totCout = parFamille.reduce((s, x) => s + x.cout, 0);
  const classement = calc.filter((c) => c.prime !== null).sort((a, b) => (vue === "meilleurs" ? (b.taux ?? 0) - (a.taux ?? 0) : (a.taux ?? 0) - (b.taux ?? 0))).slice(0, 25);
  const pct = (m: number, p: number) => (p > 0 ? `${Math.round((m / p) * 100)} %` : "—");

  return (
    <>
      <Entete surTitre="Prime CEE HT du dossier − coût de revient estimé (achat, transport, pose, VT, nacelle) · carnet à poser" titre="Rentabilité" />
      <Puces actif={famille ?? null} lien={(v) => (v ? `?famille=${v}` : "/rentabilite")} options={[{ valeur: null, libelle: "Tous" }, ...Object.entries(LIBELLES_FAMILLES).map(([v, l]) => ({ valeur: v, libelle: l }))]} />
      <section className="grille-kpi">
        <Kpi libelle="Primes HT du carnet" valeur={fmtEurosCourt(totPrime)} />
        <Kpi libelle="Coût de revient estimé" valeur={fmtEurosCourt(totCout)} />
        <Kpi libelle="Marge estimée" valeur={fmtEurosCourt(totPrime - totCout)} detail={pct(totPrime - totCout, totPrime)} couleur="var(--vert)" />
        <Kpi libelle="Dossiers au coût incomplet" valeur={calc.filter((c) => !c.complet).length} detail="prix d’achat inconnu (destrat, Thermitube, VMC)" couleur="var(--ambre)" />
      </section>

      <section className="carte defile" style={{ padding: "18px 8px 4px" }} aria-labelledby="t-fam">
        <h2 id="t-fam" style={{ padding: "0 14px" }}>Par produit</h2>
        <table className="tableau" style={{ minWidth: 760, marginTop: 8 }}>
          <thead><tr><th>Produit</th><th className="nombre">Dossiers</th><th className="nombre">Primes HT</th><th className="nombre">Coût estimé</th><th className="nombre">Marge</th><th className="nombre">Taux</th><th>À compléter</th></tr></thead>
          <tbody>
            {parFamille.map((x) => (
              <tr key={x.f}>
                <td style={{ fontWeight: 700 }}>{LIBELLES_FAMILLES[x.f]}</td><td className="nombre">{x.n}</td>
                <td className="nombre">{fmtEurosCourt(x.prime)}</td><td className="nombre">{fmtEurosCourt(x.cout)}</td>
                <td className="nombre" style={{ fontWeight: 700, color: x.marge < 0 ? "var(--rouge)" : "var(--vert)" }}>{fmtEurosCourt(x.marge)}</td>
                <td className="nombre">{pct(x.marge, x.prime)}</td>
                <td className="note">{[x.incomplet && `${x.incomplet} coût incomplet`, x.sansPrime && `${x.sansPrime} sans prime`].filter(Boolean).join(" · ") || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="carte defile" style={{ padding: "18px 8px 4px" }} aria-labelledby="t-cl">
        <div style={{ padding: "0 14px", display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "space-between", alignItems: "center" }}>
          <h2 id="t-cl">{vue === "meilleurs" ? "Dossiers les plus rentables" : "Dossiers les moins rentables"}</h2>
          <Puces actif={vue === "meilleurs" ? "meilleurs" : null} lien={(v) => `?${new URLSearchParams({ ...(famille ? { famille } : {}), ...(v ? { vue: v } : {}) })}`} options={[{ valeur: null, libelle: "Moins rentables" }, { valeur: "meilleurs", libelle: "Plus rentables" }]} />
        </div>
        <table className="tableau" style={{ minWidth: 900, marginTop: 8 }}>
          <thead><tr><th>Client</th><th>Produit</th><th className="nombre">Prime HT</th><th className="nombre">Coût estimé</th><th className="nombre">Marge</th><th className="nombre">Taux</th><th>Détail du coût</th></tr></thead>
          <tbody>
            {classement.map((c) => (
              <tr key={c.airtable_id}>
                <td style={{ fontWeight: 700 }}>{c.client} <span className="note">{c.ville}</span></td>
                <td>{LIBELLES_FAMILLES[c.famille ?? ""]}</td>
                <td className="nombre">{fmtEuros(c.prime)}</td>
                <td className="nombre">{fmtEuros(c.cout)}{!c.complet && <div><Badge type="haute">incomplet</Badge></div>}</td>
                <td className="nombre" style={{ fontWeight: 700, color: (c.marge ?? 0) < 0 ? "var(--rouge)" : "var(--vert)" }}>{fmtEuros(c.marge)}</td>
                <td className="nombre">{c.taux === null ? "—" : `${Math.round(c.taux * 100)} %`}{c.taux !== null && c.taux < -0.5 && <div><Badge type="haute">prime à vérifier</Badge></div>}</td>
                <td className="note" style={{ maxWidth: 320 }}>{c.postes.filter((p) => p.montant !== 0).map((p) => `${p.libelle} ${p.montant === null ? "?" : fmtEuros(p.montant)}`).join(" · ")}{c.bon ? ` · bon poseur réel ${fmtEuros(c.bon)}` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <p className="note">Une marge très négative vient presque toujours d’une prime incomplète dans Airtable (formule de kWh cumac non renseignée) plutôt que d’un vrai chantier à perte : vérifiez la fiche. Les coûts de référence se modifient dans Paramètres. Taux USD/EUR : {taux}.</p>
    </>
  );
}
