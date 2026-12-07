import Link from "next/link";
import { BoutonAction, Formulaire } from "@/components/Formulaire";
import { Badge, Entete, Kpi, styleChamp, styleEtiquette } from "@/components/ui";
import { aujourdhuiParis } from "@/lib/cerveau";
import { requete } from "@/lib/db";
import { fmtDate, fmtNombre } from "@/lib/format";
import { ajouterEcheance, creerCommande, marquerPayee, modifierJalons, receptionner } from "./actions";

const STATUTS: Record<string, { l: string; t: "ok" | "haute" | "moyenne" | "critique" | "info" }> = {
  a_commander: { l: "À commander", t: "moyenne" },
  commandee: { l: "Commandée", t: "moyenne" },
  en_fabrication: { l: "En fabrication", t: "moyenne" },
  expediee: { l: "Expédiée", t: "haute" },
  en_transit: { l: "En transit", t: "haute" },
  recue: { l: "Reçue", t: "ok" },
  annulee: { l: "Annulée", t: "info" },
};

type Commande = {
  id: string; numero: string | null; statut: string; fournisseur: string | null; devise: string; taux: string | null; transport: string | null;
  date_commande: string | null; fin_fab: string | null; exp_reelle: string | null; arrivee: string | null; depot: string | null; confirmee: boolean; notes: string | null;
  article: string | null; quantite: string | null; prix: string | null;
  echeances: { id: string; type: string; montant: number; devise: string; date_due: string | null; date_payee: string | null }[] | null;
};

const montant = (m: number, devise: string) => m.toLocaleString("fr-FR", { style: "currency", currency: devise, maximumFractionDigits: 0 });

export default async function Commandes({ searchParams }: { searchParams: Promise<{ c?: string; nouveau?: string; article?: string; qte?: string }> }) {
  const sp = await searchParams;
  const aujourdhui = aujourdhuiParis();
  const [commandes, articles, lieux] = await Promise.all([
    requete<Commande>(
      `select c.id::text, c.numero, c.statut, f.nom fournisseur, c.devise, c.taux_change::text taux, c.mode_transport transport,
              to_char(c.date_commande,'YYYY-MM-DD') date_commande, to_char(c.date_fin_fabrication,'YYYY-MM-DD') fin_fab,
              to_char(c.date_expedition_reelle,'YYYY-MM-DD') exp_reelle, to_char(c.date_arrivee_prevue,'YYYY-MM-DD') arrivee,
              to_char(c.date_livraison_depot,'YYYY-MM-DD') depot, coalesce(c.date_confirmee,false) confirmee, c.notes,
              (select a.libelle from lignes_commande l join references_articles a on a.id = l.article_id where l.commande_id = c.id limit 1) article,
              (select sum(l.quantite)::text from lignes_commande l where l.commande_id = c.id) quantite,
              (select max(l.prix_unitaire)::text from lignes_commande l where l.commande_id = c.id) prix,
              (select json_agg(json_build_object('id', e.id, 'type', e.type, 'montant', e.montant, 'devise', e.devise,
                 'date_due', to_char(e.date_due,'YYYY-MM-DD'), 'date_payee', to_char(e.date_payee,'YYYY-MM-DD')) order by e.date_due nulls last)
               from echeances e where e.commande_id = c.id) echeances
       from commandes c left join fournisseurs f on f.id = c.fournisseur_id
       order by case c.statut when 'recue' then 2 when 'annulee' then 3 else 0 end, coalesce(c.date_livraison_depot, c.date_arrivee_prevue) nulls last`,
    ),
    requete<{ id: string; libelle: string; code: string; fournisseur: string | null; devise: string; prix: string | null; delai: number }>(
      `select a.id::text, a.libelle, a.code, f.nom fournisseur, a.devise, a.prix_achat::text prix,
              coalesce(a.delai_fabrication_j,0)+coalesce(a.delai_transport_j,0)+coalesce(a.delai_douane_j,0) delai
       from references_articles a left join fournisseurs f on f.id = a.fournisseur_id where a.actif order by a.libelle`,
    ),
    requete<{ id: string; nom: string }>("select id::text, nom from lieux_stockage order by nom"),
  ]);
  const sel = commandes.find((c) => c.id === sp.c);
  const aPayer = commandes.flatMap((c) => (c.echeances ?? []).filter((e) => !e.date_payee).map((e) => ({ ...e, c })));
  const enRetard = commandes.filter((c) => !["recue", "annulee"].includes(c.statut) && c.depot && c.depot < aujourdhui);

  return (
    <>
      <Entete
        surTitre="Suivi des commandes, de l’acompte à la réception au dépôt · rien n’est envoyé ni payé depuis le Cerveau"
        titre="Commandes fournisseurs"
        action={<Link className="bouton" href="?nouveau=1">Nouvelle commande</Link>}
      />

      <section className="grille-kpi">
        <Kpi libelle="Commandes en cours" valeur={commandes.filter((c) => !["recue", "annulee"].includes(c.statut)).length} />
        <Kpi libelle="En retard" valeur={enRetard.length} couleur={enRetard.length ? "var(--rouge)" : undefined} detail="date de dépôt dépassée" />
        <Kpi libelle="Échéances à payer" valeur={aPayer.length} detail={aPayer.length ? `prochaine : ${fmtDate(aPayer.sort((a, b) => (a.date_due ?? "9").localeCompare(b.date_due ?? "9"))[0].date_due)}` : undefined} />
      </section>

      {sp.nouveau && (
        <section className="carte" aria-labelledby="t-new">
          <h2 id="t-new" style={{ marginBottom: 6 }}>Nouvelle commande</h2>
          <p className="note" style={{ margin: "0 0 14px" }}>Les dates de fabrication, d’arrivée et de dépôt sont calculées avec les délais de l’article (modifiables ensuite).</p>
          <Formulaire action={creerCommande} bouton="Enregistrer la commande">
            <label style={styleEtiquette}>
              Article
              <select name="article_id" style={styleChamp} required defaultValue={articles.find((a) => a.code === sp.article)?.id ?? ""}>
                <option value="" disabled>Choisir…</option>
                {articles.map((a) => <option key={a.id} value={a.id}>{a.libelle}{a.fournisseur ? ` — ${a.fournisseur}` : ""} ({a.delai} j)</option>)}
              </select>
            </label>
            <label style={{ ...styleEtiquette, flex: "0 1 140px" }}>Quantité<input name="quantite" type="number" min={1} style={styleChamp} required defaultValue={sp.qte ?? ""} /></label>
            <label style={{ ...styleEtiquette, flex: "0 1 160px" }}>Prix unitaire<input name="prix_unitaire" inputMode="decimal" style={styleChamp} placeholder="prix de l’article" /></label>
            <label style={{ ...styleEtiquette, flex: "0 1 180px" }}>Date de commande<input name="date_commande" type="date" style={styleChamp} defaultValue={aujourdhui} /></label>
            <label style={{ ...styleEtiquette, flex: "0 1 160px" }}>
              Transport
              <select name="mode_transport" style={styleChamp} defaultValue="">
                <option value="">—</option><option>Train</option><option>Maritime</option><option>Aérien</option><option>Routier</option>
              </select>
            </label>
            <label style={styleEtiquette}>N° / référence<input name="numero" style={styleChamp} placeholder="facultatif" /></label>
            <label style={{ display: "inline-flex", gap: 6, alignItems: "center", fontWeight: 600, fontSize: 14 }}><input type="checkbox" name="echeancier" /> Créer l’échéancier 30 % / 70 %</label>
            <label style={{ ...styleEtiquette, flexBasis: "100%" }}>Notes<input name="notes" style={styleChamp} /></label>
          </Formulaire>
        </section>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-start" }}>
        <section style={{ flex: "2 1 340px", minWidth: 0, display: "flex", flexDirection: "column", gap: 10 }} aria-label="Liste des commandes">
          {commandes.length === 0 && <div className="carte">Aucune commande.</div>}
          {commandes.map((c) => (
            <Link key={c.id} href={`?c=${c.id}`} className="carte" style={{ textDecoration: "none", color: "inherit", padding: "14px 18px", borderColor: sel?.id === c.id ? "var(--bleu-2)" : undefined, borderWidth: sel?.id === c.id ? 2 : 1 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <strong style={{ color: "var(--bleu)" }}>{fmtNombre(Number(c.quantite ?? 0))} × {c.article ?? "article"}</strong>
                <Badge type={c.depot && c.depot < aujourdhui && !["recue", "annulee"].includes(c.statut) ? "critique" : STATUTS[c.statut]?.t ?? "info"}>
                  {c.depot && c.depot < aujourdhui && !["recue", "annulee"].includes(c.statut) ? "En retard" : STATUTS[c.statut]?.l ?? c.statut}
                </Badge>
              </div>
              <div className="note" style={{ marginTop: 4 }}>{c.fournisseur ?? "Fournisseur ?"} · {c.numero}</div>
              <div style={{ fontSize: 14, marginTop: 6 }}>Dépôt : {fmtDate(c.depot)}{c.confirmee ? " (confirmée)" : " (estimée)"}</div>
            </Link>
          ))}
        </section>

        {sel && (
          <section className="carte" style={{ flex: "3 1 520px", minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }} aria-labelledby="t-sel">
            <div>
              <h2 id="t-sel">{fmtNombre(Number(sel.quantite ?? 0))} × {sel.article}</h2>
              <div className="note">{sel.fournisseur} · {sel.numero} · {sel.transport ?? "transport ?"}{sel.prix && ` · ${montant(Number(sel.prix), sel.devise)} l’unité`}{sel.taux && ` · taux ${sel.taux}`}</div>
              {sel.notes && <p style={{ marginBottom: 0 }}>{sel.notes}</p>}
            </div>

            <Formulaire action={modifierJalons.bind(null, sel.id)} bouton="Enregistrer les jalons">
              <label style={styleEtiquette}>
                Statut
                <select name="statut" style={styleChamp} defaultValue={sel.statut}>
                  {Object.entries(STATUTS).map(([v, s]) => <option key={v} value={v}>{s.l}</option>)}
                </select>
              </label>
              <label style={styleEtiquette}>Commande<input type="date" name="date_commande" style={styleChamp} defaultValue={sel.date_commande ?? ""} /></label>
              <label style={styleEtiquette}>Fin de fabrication<input type="date" name="date_fin_fabrication" style={styleChamp} defaultValue={sel.fin_fab ?? ""} /></label>
              <label style={styleEtiquette}>Expédition réelle<input type="date" name="date_expedition_reelle" style={styleChamp} defaultValue={sel.exp_reelle ?? ""} /></label>
              <label style={styleEtiquette}>Arrivée prévue<input type="date" name="date_arrivee_prevue" style={styleChamp} defaultValue={sel.arrivee ?? ""} /></label>
              <label style={styleEtiquette}>Livraison au dépôt<input type="date" name="date_livraison_depot" style={styleChamp} defaultValue={sel.depot ?? ""} /></label>
              <label style={{ display: "inline-flex", gap: 6, alignItems: "center", fontWeight: 600, fontSize: 14 }}><input type="checkbox" name="date_confirmee" defaultChecked={sel.confirmee} /> Date confirmée par le fournisseur</label>
            </Formulaire>

            <div>
              <h3 style={{ marginBottom: 8 }}>Échéances</h3>
              {(sel.echeances ?? []).length === 0 && <p className="note">Aucune échéance.</p>}
              {(sel.echeances ?? []).map((e) => (
                <div key={e.id} style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", padding: "8px 0", borderTop: "1px solid var(--ligne-2)" }}>
                  <span style={{ flex: "1 1 120px", fontWeight: 700, textTransform: "capitalize" }}>{e.type}</span>
                  <span style={{ flex: "1 1 120px" }}>{montant(Number(e.montant), e.devise)}</span>
                  <span style={{ flex: "1 1 120px" }}>{e.date_payee ? `payé le ${fmtDate(e.date_payee)}` : `dû le ${fmtDate(e.date_due)}`}</span>
                  {e.date_payee ? <Badge type="ok">payé</Badge> : e.date_due && e.date_due < aujourdhui ? <Badge type="critique">en retard</Badge> : <Badge type="moyenne">à payer</Badge>}
                  <BoutonAction secondaire libelle={e.date_payee ? "Annuler" : "Marquer payé"} action={marquerPayee.bind(null, e.id, !e.date_payee)} />
                </div>
              ))}
              <Formulaire action={ajouterEcheance.bind(null, sel.id)} bouton="Ajouter" style={{ marginTop: 10 }}>
                <label style={{ ...styleEtiquette, flex: "0 1 140px" }}>
                  Type
                  <select name="type" style={styleChamp}><option value="acompte">Acompte</option><option value="solde">Solde</option><option value="transport">Transport</option><option value="douane">Douane</option><option value="autre">Autre</option></select>
                </label>
                <label style={{ ...styleEtiquette, flex: "0 1 140px" }}>Montant<input name="montant" inputMode="decimal" style={styleChamp} /></label>
                <label style={{ ...styleEtiquette, flex: "0 1 100px" }}>
                  Devise
                  <select name="devise" style={styleChamp} defaultValue={sel.devise}><option>EUR</option><option>USD</option></select>
                </label>
                <label style={{ ...styleEtiquette, flex: "0 1 170px" }}>Échéance<input type="date" name="date_due" style={styleChamp} /></label>
              </Formulaire>
            </div>

            {!["recue", "annulee"].includes(sel.statut) && (
              <div>
                <h3 style={{ marginBottom: 8 }}>Réception au dépôt</h3>
                <Formulaire action={receptionner.bind(null, sel.id)} bouton="Réceptionner">
                  <label style={{ ...styleEtiquette, flex: "0 1 160px" }}>Quantité reçue<input name="quantite" type="number" min={1} style={styleChamp} defaultValue={sel.quantite ?? ""} /></label>
                  <label style={styleEtiquette}>
                    Lieu
                    <select name="lieu_id" style={styleChamp}>{lieux.map((l) => <option key={l.id} value={l.id}>{l.nom}</option>)}</select>
                  </label>
                </Formulaire>
              </div>
            )}
          </section>
        )}
      </div>
    </>
  );
}
