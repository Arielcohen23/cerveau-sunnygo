import { notFound } from "next/navigation";
import { requete } from "@/lib/db";
import { fmtDate, fmtEuros } from "@/lib/format";
import { BoutonImprimer } from "../../BoutonImprimer";

/** Bon de commande (Annexe 2 du contrat-cadre), pré-rempli depuis l'intervention et le dossier. */
export default async function BonDeCommande({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [b] = await requete<{
    numero: string; emission: string | null; lignes: { libelle: string; quantite: number; prix_unitaire: number }[]; montant_ht: string; statut: string;
    entreprise: string; contrat: string | null; lots: string[] | null; garantie: string | null;
    adresse: string | null; ville: string | null; cp: string | null; produit: string | null; reference: string | null;
    debut: string | null; fin: string | null; vt: string | null; nacelle: boolean | null;
  }>(
    `select b.numero, to_char(b.date_emission,'YYYY-MM-DD') emission, b.lignes, b.montant_ht, b.statut,
            p.entreprise, c.numero contrat, c.lots, c.garantie,
            d.adresse_travaux adresse, d.ville, d.code_postal cp, d.type_produit produit, d.reference_produit reference,
            to_char(i.date_debut_prevue,'YYYY-MM-DD') debut, to_char(i.date_fin_prevue,'YYYY-MM-DD') fin,
            (select to_char(min(v.date_debut_prevue),'YYYY-MM-DD') from interventions v where v.dossier_airtable_id = b.dossier_airtable_id and v.type = 'vt') vt,
            i.nacelle_necessaire nacelle
     from bons_commande b join poseurs p on p.id = b.poseur_id
       left join contrats c on c.poseur_id = p.id and c.statut = 'signe'
       left join dossiers d on d.airtable_id = b.dossier_airtable_id
       left join interventions i on i.id = b.intervention_id
     where b.id = $1`,
    [id],
  );
  if (!b) notFound();
  const accepte = b.statut === "accepte";

  const ligne = (r: string, v: React.ReactNode) => <tr><td style={{ width: "38%", fontWeight: 700 }}>{r}</td><td>{v}</td></tr>;
  return (
    <>
      <BoutonImprimer />
      <article className="doc">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-couleur.png" alt="SunnyGo" style={{ width: 160 }} />
        <h1 style={{ marginTop: 18 }}>Bon de commande {b.numero}</h1>
        <p>Annexe 2 du contrat-cadre de sous-traitance {b.contrat ?? "(contrat à signer)"}. Ferme après acceptation écrite du sous-traitant sous 48 heures ; le silence vaut refus.</p>
        <table>
          <tbody>
            {ligne("Date d’émission", fmtDate(b.emission) === "—" ? "à l’envoi" : fmtDate(b.emission))}
            {ligne("Sous-traitant", b.entreprise)}
            {ligne("Lot(s)", b.lots?.join(" / ") ?? "—")}
            {ligne("Adresse du chantier", [b.adresse, [b.cp, b.ville].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "—")}
            {ligne("Contact sur site", accepte ? "communiqué par le référent SunnyGo" : "communiqué après acceptation")}
            {ligne("Produit et exigences techniques", [b.produit, b.reference].filter(Boolean).join(" — ") || "—")}
            {ligne("Matériel fourni par SunnyGo", "livré sur chantier (aérothermes, destrats ou luminaires, supports, câbles, protections, coffrets)")}
            {ligne("Nacelle mise à disposition", b.nacelle === false ? "Non" : "Oui")}
            {ligne("Date de visite technique", fmtDate(b.vt))}
            {ligne("Période d’intervention", b.debut ? `du ${fmtDate(b.debut)} au ${fmtDate(b.fin ?? b.debut)}` : "—")}
            {ligne("Garantie de paiement (art. 8)", b.garantie === "caution" ? "Caution" : "Délégation de paiement")}
            {ligne("Référent SunnyGo", "Sofiane — s.bahri@sunnygo.fr")}
          </tbody>
        </table>

        <h2>Prestations et prix forfaitaire HT</h2>
        <table>
          <thead><tr><th>Prestation</th><th style={{ textAlign: "right" }}>Quantité</th><th style={{ textAlign: "right" }}>Prix unitaire HT</th><th style={{ textAlign: "right" }}>Total HT</th></tr></thead>
          <tbody>
            {b.lignes.map((l, i) => (
              <tr key={i}><td>{l.libelle}</td><td style={{ textAlign: "right" }}>{l.quantite}</td><td style={{ textAlign: "right" }}>{fmtEuros(l.prix_unitaire)}</td><td style={{ textAlign: "right" }}>{fmtEuros(l.quantite * l.prix_unitaire)}</td></tr>
            ))}
            <tr><td colSpan={3} style={{ fontWeight: 700 }}>Total forfaitaire HT (autoliquidation de TVA)</td><td style={{ textAlign: "right", fontWeight: 700 }}>{fmtEuros(Number(b.montant_ht))}</td></tr>
          </tbody>
        </table>

        <h2>Acceptation du sous-traitant</h2>
        <table><tbody><tr><td style={{ height: 80 }}>Date, nom, signature :</td></tr></tbody></table>
        <p style={{ fontSize: 11.5, color: "var(--gris)" }}>La facture doit rappeler le numéro {b.numero}, l’adresse du chantier et porter la mention « Autoliquidation ». Elle n’est payable qu’après remise du dossier de fin de chantier (Annexe 3).</p>
      </article>
    </>
  );
}
