import Link from "next/link";
import { Formulaire } from "@/components/Formulaire";
import { Badge, Entete, Kpi, Puces, styleChamp, styleEtiquette } from "@/components/ui";
import { aujourdhuiParis } from "@/lib/cerveau";
import { departTresorerie, fluxTresorerie } from "@/lib/fluxTresorerie";
import { fmtDate, fmtEuros, fmtEurosCourt } from "@/lib/format";
import { ajouterJours } from "@/lib/mrp/projection";
import { utilisateurCourant } from "@/lib/supabase/server";
import { pointBas, soldesHebdo, type Flux } from "@/lib/tresorerie";
import { majSoldeDepart, majTauxUsd } from "./actions";

const CERT = { certain: { l: "Certain", t: "ok" as const }, estime: { l: "Estimé", t: "haute" as const }, conditionne: { l: "Conditionné", t: "moyenne" as const } };

export default async function Tresorerie({ searchParams }: { searchParams: Promise<{ cee?: string; achats?: string; filtre?: string; attente?: string }> }) {
  const sp = await searchParams;
  const avecCee = sp.cee !== "non";
  const avecAttente = sp.attente === "oui";
  const avecAchats = sp.achats === "oui";
  const moi = await utilisateurCourant();
  if (moi?.role !== "direction") return <Entete titre="Trésorerie" surTitre="Page réservée à la direction." />;

  const aujourdhui = aujourdhuiParis();
  const depart = await departTresorerie();
  const { flux: tous, nonPlanifie, taux } = await fluxTresorerie({ achatsRecommandes: avecAchats });
  const attente = tous.filter((f) => f.categorie === "cee_attente");
  const totalAttente = attente.reduce((s, f) => s + f.montant, 0);
  const flux = tous.filter((f) => (avecCee || f.categorie !== "cee") && (avecAttente || f.categorie !== "cee_attente"));
  const semaines = soldesHebdo(depart.montant, aujourdhui, flux, 26);
  const bas = pointBas(semaines);
  const horizon = ajouterJours(aujourdhui, 91);
  const sorties13 = flux.filter((f) => f.montant < 0 && f.date < horizon).reduce((s, f) => s + f.montant, 0);
  const entrees13 = flux.filter((f) => f.montant > 0 && f.date < horizon).reduce((s, f) => s + f.montant, 0);
  const max = Math.max(1, ...semaines.map((s) => Math.abs(s.solde)));
  // Les primes CEE sont regroupées par date pour garder la liste lisible.
  const brut = flux.filter((f) => f.date < ajouterJours(aujourdhui, 60) && (!sp.filtre || f.categorie === sp.filtre || (sp.filtre === "cee" && f.categorie === "cee_attente")));
  const groupes = new Map<string, Flux & { n: number }>();
  const liste: (Flux & { n?: number })[] = [];
  for (const f of brut) {
    if (f.categorie !== "cee" && f.categorie !== "cee_attente") { liste.push(f); continue; }
    const k = `${f.date}|${f.categorie}`;
    const g = groupes.get(k);
    if (g) { g.montant += f.montant; g.n++; g.libelle = `Primes CEE — ${g.n} dossiers${f.categorie === "cee_attente" ? " posés en attente de paiement" : ""}`; }
    else { const n = { ...f, n: 1 }; groupes.set(k, n); liste.push(n); }
  }
  liste.sort((a, b) => a.date.localeCompare(b.date));
  const lien = (k: string, v: string | null) => {
    const p = new URLSearchParams();
    const all: Record<string, string | undefined> = { cee: sp.cee, achats: sp.achats, filtre: sp.filtre, attente: sp.attente, [k]: v ?? undefined };
    for (const [a, b] of Object.entries(all)) if (b) p.set(a, b);
    return p.toString() ? `?${p}` : "/tresorerie";
  };

  return (
    <>
      <Entete surTitre={`Départ : ${fmtEuros(depart.montant)} au ${fmtDate(depart.date)} · USD/EUR ${taux}`} titre="Trésorerie prévisionnelle" />

      <section className="grille-kpi">
        <Kpi libelle="Solde de départ" valeur={fmtEurosCourt(depart.montant)} detail={`au ${fmtDate(depart.date)}`} />
        <Kpi libelle="Point bas (6 mois)" valeur={bas ? fmtEurosCourt(bas.solde) : "—"} detail={bas ? `semaine du ${fmtDate(bas.debut)}` : undefined} couleur={bas && bas.solde < 50000 ? "var(--rouge)" : undefined} />
        <Kpi libelle="Sorties à 13 semaines" valeur={fmtEurosCourt(-sorties13)} />
        <Kpi libelle="Entrées à 13 semaines" valeur={fmtEurosCourt(entrees13)} detail={avecCee ? "primes CEE estimées" : "primes CEE exclues"} />
        <Kpi libelle="Primes posées, en attente de paiement" valeur={fmtEurosCourt(totalAttente)} detail={`${attente.length} dossiers · ${avecAttente ? "comptées" : "non comptées"}`} />
        <Kpi libelle="Primes sans date de pose valable" valeur={fmtEurosCourt(nonPlanifie)} detail="non comptées : à planifier (dont dates Airtable dépassées)" />
      </section>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
        <Puces actif={avecCee ? "oui" : "non"} lien={(v) => lien("cee", v === "non" ? "non" : null)} options={[{ valeur: "oui", libelle: "Avec primes CEE" }, { valeur: "non", libelle: "Sans primes CEE" }]} />
        <Puces actif={avecAchats ? "oui" : "non"} lien={(v) => lien("achats", v === "oui" ? "oui" : null)} options={[{ valeur: "non", libelle: "Commandes passées seulement" }, { valeur: "oui", libelle: "+ achats recommandés" }]} />
        <Puces actif={avecAttente ? "oui" : "non"} lien={(v) => lien("attente", v === "oui" ? "oui" : null)} options={[{ valeur: "non", libelle: "Sans primes posées en attente" }, { valeur: "oui", libelle: "+ primes posées en attente (sous 7 j)" }]} />
      </div>

      <section className="carte" aria-labelledby="t-courbe">
        <h2 id="t-courbe">Solde en fin de semaine</h2>
        <div role="img" aria-label="Solde de trésorerie projeté semaine par semaine" style={{ display: "flex", alignItems: "flex-end", gap: 5, height: 220, marginTop: 16, borderBottom: "1px solid #d3dbee", paddingBottom: 4 }}>
          {semaines.map((s) => (
            <div key={s.debut} title={`Semaine du ${fmtDate(s.debut)} : ${fmtEuros(s.solde)} (entrées ${fmtEuros(s.entrees)}, sorties ${fmtEuros(s.sorties)})`}
              style={{ flex: 1, minWidth: 0, height: `${Math.max(2, (Math.abs(s.solde) / max) * 200)}px`, borderRadius: "4px 4px 0 0",
                background: s.solde < 0 ? "var(--rouge)" : s.debut === bas?.debut ? "var(--orange)" : "var(--bleu-2)" }} />
          ))}
        </div>
        <div style={{ display: "flex", gap: 5, marginTop: 6 }}>
          {semaines.map((s, i) => <span key={s.debut} style={{ flex: 1, minWidth: 0, fontSize: 10.5, color: "var(--gris)", textAlign: "center" }}>{i % 2 === 0 ? fmtDate(s.debut).slice(0, 5) : ""}</span>)}
        </div>
        <p className="note" style={{ marginTop: 10 }}>Orange : point bas · Rouge : solde négatif. Survolez une barre pour le détail. Les primes CEE sont estimées : fin de pose + délai de contrôle et de paiement de chaque produit.</p>
      </section>

      <section className="carte defile" style={{ padding: "18px 8px 4px" }} aria-labelledby="t-flux">
        <div style={{ padding: "0 14px", display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
          <h2 id="t-flux">Mouvements des 60 prochains jours</h2>
          <Puces actif={sp.filtre ?? null} lien={(v) => lien("filtre", v)} options={[{ valeur: null, libelle: "Tous" }, { valeur: "fournisseur", libelle: "Fournisseurs" }, { valeur: "transport", libelle: "Transport" }, { valeur: "poseur", libelle: "Poseurs" }, { valeur: "cee", libelle: "Primes CEE" }]} />
        </div>
        <table className="tableau" style={{ minWidth: 700, marginTop: 8 }}>
          <thead><tr><th>Date</th><th>Objet</th><th>Fiabilité</th><th className="nombre">Montant</th></tr></thead>
          <tbody>
            {liste.slice(0, 150).map((f, i) => (
              <tr key={i}>
                <td style={{ fontWeight: 700 }}>{f.date < aujourdhui ? <Badge type="critique">{fmtDate(f.date)}</Badge> : fmtDate(f.date)}</td>
                <td>{f.libelle}</td>
                <td><Badge type={CERT[f.certitude].t}>{CERT[f.certitude].l}</Badge></td>
                <td className="nombre" style={{ fontWeight: 700, color: f.montant < 0 ? "var(--rouge)" : "var(--vert)" }}>{fmtEuros(f.montant)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {liste.length > 150 && <p className="note" style={{ padding: "0 14px" }}>{liste.length - 150} autres mouvements non affichés.</p>}
      </section>

      <section className="carte" aria-labelledby="t-param">
        <h2 id="t-param" style={{ marginBottom: 12 }}>Réglages</h2>
        <Formulaire action={majSoldeDepart} bouton="Mettre à jour le solde">
          <label style={styleEtiquette}>Solde bancaire (€)<input name="montant" inputMode="decimal" style={styleChamp} defaultValue={depart.montant} /></label>
          <label style={styleEtiquette}>Au<input name="date" type="date" style={styleChamp} defaultValue={aujourdhui} /></label>
        </Formulaire>
        <div style={{ height: 12 }} />
        <Formulaire action={majTauxUsd} bouton="Mettre à jour le taux">
          <label style={styleEtiquette}>1 USD = … EUR<input name="taux" inputMode="decimal" style={styleChamp} defaultValue={taux} /></label>
        </Formulaire>
        <p className="note" style={{ marginBottom: 0 }}>Les paiements fournisseurs se marquent dans <Link href="/commandes">Commandes fournisseurs</Link>.</p>
      </section>
    </>
  );
}
