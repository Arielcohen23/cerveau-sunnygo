import { notFound } from "next/navigation";
import { requete } from "@/lib/db";
import { aujourdhuiParis } from "@/lib/cerveau";
import { fmtDate } from "@/lib/format";
import { etatPiece, finValidite, piecesRequises, TYPES_PIECES, type Piece } from "@/lib/poseurs";
import { BoutonImprimer } from "../../BoutonImprimer";

const LOTS: Record<string, { titre: string; familles: string[] }> = {
  A: { titre: "Lot A — Aérothermes électriques", familles: ["AERO"] },
  B: { titre: "Lot B — Destratificateurs d’air", familles: ["DESTRAT"] },
  C: { titre: "Lot C — Éclairage LED intérieur, secteur agricole", familles: ["LED"] },
  D: { titre: "Lot D — Éclairage LED intérieur, secteur tertiaire", familles: ["LED"] },
};

/**
 * Fiche de contrat pré-remplie : identité des parties, lots, Annexe 1 (grille tarifaire) et Annexe 3 (pièces).
 * À joindre au contrat-cadre SunnyGo PRO (modèle 2026), qui reste le document juridique de référence.
 */
export default async function FicheContrat({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [c] = await requete<{ numero: string; lots: string[]; garantie: string; statut: string; signature: string | null; entreprise: string; contact: string | null; siren: string | null; forme: string | null; adresse: string | null; email: string | null; telephone: string | null; poseur_id: string }>(
    `select c.numero, c.lots, c.garantie, c.statut, to_char(c.date_signature,'YYYY-MM-DD') signature, p.entreprise, p.contact, p.siren,
            p.forme_juridique forme, p.adresse_depart adresse, p.email, p.telephone, p.id::text poseur_id
     from contrats c join poseurs p on p.id = c.poseur_id where c.id = $1`,
    [id],
  );
  if (!c) notFound();
  const familles = [...new Set(c.lots.flatMap((l) => LOTS[l]?.familles ?? []))];
  const [tarifs, pieces] = await Promise.all([
    requete<{ libelle: string; unite: string; prix_ht: string; famille: string }>(
      `select distinct on (libelle) libelle, unite, prix_ht, famille from tarifs_poseurs
       where famille = any($2) and (poseur_id = $1 or poseur_id is null) order by libelle, poseur_id nulls last`,
      [c.poseur_id, familles],
    ),
    requete<Piece>("select type, to_char(date_document,'YYYY-MM-DD') date_document, to_char(date_validite,'YYYY-MM-DD') date_validite, fichier from pieces_poseurs where poseur_id = $1", [c.poseur_id]),
  ]);
  const aujourdhui = aujourdhuiParis();
  const formes: Record<string, string> = { societe: "Société", ei: "Entreprise individuelle", micro: "Micro-entrepreneur" };

  return (
    <>
      <BoutonImprimer />
      <article className="doc">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-couleur.png" alt="SunnyGo" style={{ width: 160 }} />
        <h1 style={{ marginTop: 18 }}>Contrat-cadre de sous-traitance n° {c.numero}</h1>
        <p>Conditions particulières et annexes, à joindre au contrat-cadre SunnyGo PRO (modèle 2026, loi n° 75-1334 du 31 décembre 1975).</p>

        <h2>Les parties</h2>
        <table>
          <tbody>
            <tr><td style={{ width: "35%", fontWeight: 700 }}>Entrepreneur principal</td><td>SAS SunnyGo, représentée par Andy LAYANI, Président</td></tr>
            <tr><td style={{ fontWeight: 700 }}>Sous-traitant</td><td>{c.entreprise}{c.forme ? ` (${formes[c.forme] ?? c.forme})` : ""}<br />SIREN : {c.siren ?? "à compléter"}<br />Adresse : {c.adresse ?? "à compléter"}<br />Représenté par : {c.contact ?? "à compléter"}<br />{[c.email, c.telephone].filter(Boolean).join(" · ")}</td></tr>
          </tbody>
        </table>

        <h2>Article 2 — Lots confiés</h2>
        <ul>{c.lots.map((l) => <li key={l}>{LOTS[l]?.titre ?? `Lot ${l}`}</li>)}</ul>

        <h2>Article 8 — Garantie de paiement retenue</h2>
        <p>{c.garantie === "caution" ? "Caution personnelle et solidaire obtenue par SunnyGo auprès d’un établissement qualifié." : "Délégation de paiement du Maître d’ouvrage au profit du Sous-traitant, à hauteur des prestations exécutées."}</p>

        <h2>Annexe 1 — Grille tarifaire (prix forfaitaires HT, déplacement inclus)</h2>
        <table>
          <thead><tr><th>Prestation</th><th>Unité</th><th style={{ textAlign: "right" }}>Prix HT</th></tr></thead>
          <tbody>
            {tarifs.map((t) => (
              <tr key={t.libelle}><td>{t.libelle}</td><td>{t.unite === "piece" ? "par unité" : t.unite === "m2" ? "par m²" : "par chantier"}</td>
                <td style={{ textAlign: "right" }}>{Number(t.prix_ht).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })}</td></tr>
            ))}
          </tbody>
        </table>
        <p>Suppléments éventuels convenus : aucun.</p>

        <h2>Annexe 3 — Pièces à fournir à la signature</h2>
        <table>
          <thead><tr><th>Pièce</th><th>État au {fmtDate(aujourdhui)}</th><th>Valable jusqu’au</th></tr></thead>
          <tbody>
            {piecesRequises(c.forme).map((t) => {
              const p = pieces.find((x) => x.type === t);
              const e = etatPiece(p, aujourdhui);
              return <tr key={t}><td>{TYPES_PIECES[t].libelle}</td><td>{{ valide: "Reçue", bientot: "Reçue, expire bientôt", expiree: "Expirée", manquante: "À fournir" }[e]}</td><td>{fmtDate(p ? finValidite(p) : null)}</td></tr>;
            })}
          </tbody>
        </table>

        <h2>Signatures</h2>
        <table>
          <thead><tr><th>Pour SunnyGo</th><th>Pour le Sous-traitant</th></tr></thead>
          <tbody>
            <tr><td>Andy LAYANI, Président</td><td>{c.contact ?? "Nom, fonction"}</td></tr>
            <tr><td style={{ height: 90 }}>Mention « Lu et approuvé », date, signature et cachet</td><td>Mention « Lu et approuvé », date, signature et cachet</td></tr>
          </tbody>
        </table>
        <p style={{ fontSize: 11.5, color: "var(--gris)" }}>Document généré par le Cerveau SunnyGo le {fmtDate(aujourdhui)}. Le contrat-cadre (articles 1 à 16) s’applique dans son intégralité.</p>
      </article>
    </>
  );
}
