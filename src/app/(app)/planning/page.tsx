import Link from "next/link";
import { BoutonAction, Formulaire } from "@/components/Formulaire";
import { Badge, Entete, Puces, styleChamp, styleEtiquette } from "@/components/ui";
import { aujourdhuiParis } from "@/lib/cerveau";
import { requete } from "@/lib/db";
import { fmtDate, fmtEuros, fmtNombre } from "@/lib/format";
import { lundi, ajouterJours } from "@/lib/mrp/projection";
import { dateLimiteJ7, DUREE_VT, dureePose } from "@/lib/planning";
import { LIBELLES_FAMILLES } from "@/lib/poseurs";
import { basculerJ7, changerStatut, creerBon, deplacer, planifier } from "./actions";

type Interv = {
  id: string; type: string; statut: string; poseur_id: string | null; debut: string; fin: string; client: string | null; ville: string | null;
  famille: string | null; destrats_commandes: boolean; materiel_elec_commande: boolean; nacelle_reservee: boolean; nacelle_necessaire: boolean;
  dossier: string; duree: number; bon: string | null; bon_id: string | null; qte_destrat: number | null; photos_certificall: boolean; docs: number;
};

const COULEURS: Record<string, string> = { planifiee: "#162CA1", demarree: "#0E7C70", terminee: "#067647", validee: "#4A5672", annulee: "#B9C4E4" };
const TYPES: Record<string, string> = { vt: "VT", pose: "Pose", sav: "SAV" };

function joursOuvres(debut: string, n: number): string[] {
  const out: string[] = [];
  let d = debut;
  while (out.length < n) {
    const j = new Date(d + "T12:00:00Z").getUTCDay();
    if (j !== 0 && j !== 6) out.push(d);
    d = ajouterJours(d, 1);
  }
  return out;
}

export default async function Planning({ searchParams }: { searchParams: Promise<{ semaine?: string; i?: string; planifier?: string; famille?: string }> }) {
  const sp = await searchParams;
  const aujourdhui = aujourdhuiParis();
  const debut = lundi(sp.semaine && /^\d{4}-\d{2}-\d{2}$/.test(sp.semaine) ? sp.semaine : aujourdhui);
  const jours = joursOuvres(debut, 10);
  const finFenetre = jours[jours.length - 1];

  const [poseurs, interv, airtableSeul, aPlanifier] = await Promise.all([
    requete<{ id: string; entreprise: string; familles: string[] | null }>(
      "select id::text, entreprise, familles from poseurs where statut = 'actif' order by entreprise",
    ),
    requete<Interv>(
      `select i.id::text, i.type::text, i.statut, i.poseur_id::text, to_char(i.date_debut_prevue,'YYYY-MM-DD') debut,
              to_char(coalesce(i.date_fin_prevue,i.date_debut_prevue),'YYYY-MM-DD') fin, d.nom_entreprise client, d.ville, d.famille,
              i.destrats_commandes, i.materiel_elec_commande, i.nacelle_reservee, coalesce(i.nacelle_necessaire,true) nacelle_necessaire,
              i.dossier_airtable_id dossier, coalesce(i.duree_jours_calculee,1)::float duree, d.qte_destrat::float,
              (select b.numero from bons_commande b where b.intervention_id = i.id and b.statut <> 'refuse' limit 1) bon,
              (select b.id::text from bons_commande b where b.intervention_id = i.id and b.statut <> 'refuse' limit 1) bon_id,
              coalesce(i.photos_certificall,false) photos_certificall, coalesce(array_length(i.documents_fin,1),0) docs
       from interventions i left join dossiers d on d.airtable_id = i.dossier_airtable_id
       where i.statut <> 'annulee' and (i.date_debut_prevue <= $2 and coalesce(i.date_fin_prevue,i.date_debut_prevue) >= $1
              or i.id::text = $3)`,
      [debut, finFenetre, sp.i ?? ""],
    ),
    requete<{ airtable_id: string; client: string | null; ville: string | null; jour: string; famille: string | null }>(
      `select d.airtable_id, d.nom_entreprise client, d.ville, to_char(d.date_installation at time zone 'Europe/Paris','YYYY-MM-DD') jour, d.famille
       from dossiers d
       where d.actif and (d.date_installation at time zone 'Europe/Paris')::date between $1 and $2
         and not exists (select 1 from interventions i where i.dossier_airtable_id = d.airtable_id and i.type = 'pose' and i.statut <> 'annulee')
       order by jour`,
      [debut, finFenetre],
    ),
    requete<{ airtable_id: string; client: string | null; ville: string | null; departement: string | null; famille: string | null; qte_aero: number | null; qte_destrat: number | null; qte_led: number | null; qte_produit_1: number | null; surface_m2: number | null; date_installation: string | null; prime: string | null; vt: boolean }>(
      `select d.airtable_id, d.nom_entreprise client, d.ville, d.departement, d.famille, d.qte_aero::float, d.qte_destrat::float, d.qte_led::float,
              d.qte_produit_1::float, d.surface_m2::float, to_char(d.date_installation at time zone 'Europe/Paris','YYYY-MM-DD') date_installation, d.montant_prime_ht prime,
              exists (select 1 from interventions v where v.dossier_airtable_id = d.airtable_id and v.type = 'vt' and v.statut <> 'annulee') vt
       from dossiers d
       where d.actif and ($1::text is null or d.famille = $1)
         and not exists (select 1 from interventions i where i.dossier_airtable_id = d.airtable_id and i.type = 'pose' and i.statut <> 'annulee')
       order by d.date_installation nulls last, d.montant_prime_ht desc nulls last limit 60`,
      [sp.famille ?? null],
    ),
  ]);

  const sel = sp.i ? interv.find((x) => x.id === sp.i) : undefined;
  const aPlan = sp.planifier ? aPlanifier.find((x) => x.airtable_id === sp.planifier) ?? (await requete<(typeof aPlanifier)[number]>(
    `select airtable_id, nom_entreprise client, ville, departement, famille, qte_aero::float, qte_destrat::float, qte_led::float, qte_produit_1::float, surface_m2::float,
            to_char(date_installation at time zone 'Europe/Paris','YYYY-MM-DD') date_installation, montant_prime_ht prime, false vt from dossiers where airtable_id = $1`, [sp.planifier]))[0] : undefined;
  const q = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const all = { semaine: debut, famille: sp.famille, ...extra };
    for (const [k, v] of Object.entries(all)) if (v) p.set(k, v);
    return `?${p}`;
  };
  const col = (d: string) => {
    const i = jours.findIndex((j) => j >= d);
    return i < 0 ? jours.length : i;
  };
  const lanes = poseurs.map((p) => ({ ...p, bars: interv.filter((x) => x.poseur_id === p.id) }));

  return (
    <>
      <Entete
        surTitre={`Semaines du ${fmtDate(debut)} au ${fmtDate(finFenetre)} · les dates planifiées sont reportées dans Airtable`}
        titre="Planning des installations"
        action={
          <div style={{ display: "flex", gap: 8 }}>
            <Link className="bouton secondaire" href={q({ semaine: ajouterJours(debut, -14), i: undefined })}>← 2 semaines</Link>
            <Link className="bouton secondaire" href={q({ semaine: lundi(aujourdhui), i: undefined })}>Aujourd’hui</Link>
            <Link className="bouton secondaire" href={q({ semaine: ajouterJours(debut, 14), i: undefined })}>2 semaines →</Link>
          </div>
        }
      />

      {aPlan && (
        <section className="carte" aria-labelledby="t-plan" style={{ borderColor: "var(--bleu-2)" }}>
          <h2 id="t-plan">Planifier : {aPlan.client}</h2>
          <p className="note" style={{ margin: "4px 0 14px" }}>
            {aPlan.ville} ({aPlan.departement}) · {LIBELLES_FAMILLES[aPlan.famille ?? ""] ?? aPlan.famille} ·
            durée de pose calculée : {dureePose(aPlan)} j pour une équipe · VT : {DUREE_VT} j
            {aPlan.date_installation && ` · date déjà dans Airtable : ${fmtDate(aPlan.date_installation)}`}
          </p>
          <Formulaire action={planifier.bind(null, aPlan.airtable_id)} bouton="Planifier et mettre à jour Airtable">
            <label style={styleEtiquette}>
              Type
              <select name="type" style={styleChamp} defaultValue={aPlan.vt ? "pose" : "vt"}>
                <option value="vt">Visite technique</option>
                <option value="pose">Pose</option>
                <option value="sav">SAV</option>
              </select>
            </label>
            <label style={styleEtiquette}>
              Poseur
              <select name="poseur_id" style={styleChamp} required defaultValue="">
                <option value="" disabled>Choisir…</option>
                {poseurs.filter((p) => !aPlan.famille || p.familles?.includes(aPlan.famille)).map((p) => <option key={p.id} value={p.id}>{p.entreprise}</option>)}
                <optgroup label="Autres poseurs">
                  {poseurs.filter((p) => aPlan.famille && !p.familles?.includes(aPlan.famille)).map((p) => <option key={p.id} value={p.id}>{p.entreprise}</option>)}
                </optgroup>
              </select>
            </label>
            <label style={styleEtiquette}>Début<input type="date" name="date_debut" style={styleChamp} required defaultValue={aPlan.date_installation ?? ""} /></label>
            <label style={{ display: "inline-flex", gap: 6, alignItems: "center", fontWeight: 600, fontSize: 14 }}><input type="checkbox" name="nacelle" defaultChecked /> Nacelle nécessaire</label>
            <label style={{ ...styleEtiquette, flexBasis: "100%" }}>Notes<input name="notes" style={styleChamp} /></label>
          </Formulaire>
          <p className="note" style={{ marginBottom: 0 }}><Link href={q({ planifier: undefined })}>Fermer</Link></p>
        </section>
      )}

      <section className="carte defile" aria-label="Diagramme de Gantt" style={{ padding: 16 }}>
        <div style={{ minWidth: 1000 }}>
          <div style={{ display: "grid", gridTemplateColumns: `200px repeat(${jours.length}, minmax(0,1fr))`, borderBottom: "1px solid var(--ligne)" }}>
            <div style={{ padding: "8px 10px", fontSize: 13, fontWeight: 700, color: "var(--bleu)" }}>Équipe</div>
            {jours.map((j) => (
              <div key={j} style={{ padding: "8px 4px", fontSize: 12, fontWeight: 700, textAlign: "center", color: j === aujourdhui ? "var(--orange)" : "var(--bleu)", borderLeft: "1px solid var(--ligne-2)" }}>
                {new Date(j + "T12:00:00Z").toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" })}
              </div>
            ))}
          </div>
          {lanes.map((l) => (
            <div key={l.id} style={{ display: "grid", gridTemplateColumns: `200px repeat(${jours.length}, minmax(0,1fr))`, gridAutoRows: "minmax(50px,auto)", borderBottom: "1px solid var(--ligne-2)", alignItems: "center" }}>
              <div style={{ padding: "6px 10px", gridRow: 1 }}>
                <Link href={`/poseurs/${l.id}`} style={{ fontWeight: 700, fontSize: 14, textDecoration: "none" }}>{l.entreprise}</Link>
                <div className="note">{(l.familles ?? []).map((f) => LIBELLES_FAMILLES[f] ?? f).join(", ")}</div>
              </div>
              {l.bars.map((b, k) => {
                const c0 = Math.max(0, col(b.debut));
                const c1 = Math.min(jours.length - 1, Math.max(c0, col(b.fin) - (jours.includes(b.fin) ? 0 : 1)));
                const manque = b.type === "pose" && b.statut === "planifiee" && b.debut <= ajouterJours(aujourdhui, 7) &&
                  ((b.nacelle_necessaire && !b.nacelle_reservee) || (["AERO", "DESTRAT"].includes(b.famille ?? "") && (!b.destrats_commandes || (b.famille === "AERO" && !b.materiel_elec_commande))));
                return (
                  <Link key={b.id} href={q({ i: b.id })} title={`${b.client} — ${fmtDate(b.debut)} → ${fmtDate(b.fin)}`}
                    style={{ gridRow: k + 1, gridColumn: `${c0 + 2} / ${c1 + 3}`, margin: "4px 3px", padding: "5px 8px", borderRadius: 9, fontSize: 12, textDecoration: "none", color: "#fff", overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis",
                      background: manque ? "var(--rouge)" : COULEURS[b.statut] ?? "#162CA1", outline: sel?.id === b.id ? "3px solid var(--jaune)" : undefined }}>
                    <strong>{TYPES[b.type]}</strong> {b.client}
                  </Link>
                );
              })}
            </div>
          ))}
          {airtableSeul.length > 0 && (
            <div style={{ display: "grid", gridTemplateColumns: `200px repeat(${jours.length}, minmax(0,1fr))`, gridAutoRows: "minmax(44px,auto)", alignItems: "center", background: "var(--brume)" }}>
              <div style={{ padding: "6px 10px", gridRow: 1 }}><div style={{ fontWeight: 700, fontSize: 14 }}>Dates Airtable</div><div className="note">sans poseur affecté</div></div>
              {airtableSeul.map((a, k) => (
                <Link key={a.airtable_id} href={q({ planifier: a.airtable_id })} style={{ gridRow: k + 1, gridColumn: `${col(a.jour) + 2} / span 1`, margin: "3px", padding: "4px 6px", borderRadius: 8, fontSize: 11.5, border: "2px dashed var(--bleu-2)", color: "var(--bleu-2)", textDecoration: "none", overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis", background: "#fff" }}>
                  {a.client}
                </Link>
              ))}
            </div>
          )}
        </div>
        <p className="note" style={{ marginTop: 10 }}>Bleu : planifié · Vert : démarré / terminé · Rouge : prérequis J-7 manquant · Pointillés : date saisie dans Airtable sans poseur affecté (cliquer pour planifier).</p>
      </section>

      {sel && (
        <section className="carte" aria-labelledby="t-sel" style={{ borderColor: "var(--bleu-2)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
            <h2 id="t-sel">{TYPES[sel.type]} — {sel.client} {sel.ville && <span className="note">({sel.ville})</span>}</h2>
            <Link href={q({ i: undefined })} className="note">Fermer</Link>
          </div>
          <p className="note">Du {fmtDate(sel.debut)} au {fmtDate(sel.fin)} · {sel.duree} j · statut : <strong>{sel.statut}</strong>
            {sel.type === "pose" && ` · commandes à passer avant le ${fmtDate(dateLimiteJ7(sel.debut))}`}</p>

          {sel.type === "pose" && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, margin: "10px 0" }}>
              {[
                { c: "destrats_commandes" as const, l: "Destrats commandés", v: sel.destrats_commandes, show: ["AERO", "DESTRAT"].includes(sel.famille ?? "") && (sel.qte_destrat ?? 0) > 0 },
                { c: "materiel_elec_commande" as const, l: "Matériel électrique commandé", v: sel.materiel_elec_commande, show: sel.famille === "AERO" },
                { c: "nacelle_reservee" as const, l: "Nacelle réservée", v: sel.nacelle_reservee, show: sel.nacelle_necessaire },
              ].filter((x) => x.show).map((x) => (
                <div key={x.c} style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 12px", borderRadius: 10, background: x.v ? "var(--vert-fond)" : "var(--rouge-fond)" }}>
                  <strong style={{ color: x.v ? "var(--vert)" : "var(--rouge)" }}>{x.v ? "✓" : "!"}</strong> {x.l}
                  <BoutonAction secondaire libelle={x.v ? "Annuler" : "Fait"} action={basculerJ7.bind(null, sel.id, x.c, !x.v)} />
                </div>
              ))}
            </div>
          )}

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "flex-start", margin: "12px 0" }}>
            {sel.statut === "planifiee" && <BoutonAction libelle="Chantier démarré" action={changerStatut.bind(null, sel.id, "demarree")} />}
            {(sel.statut === "planifiee" || sel.statut === "demarree") && <BoutonAction libelle="Chantier terminé" action={changerStatut.bind(null, sel.id, "terminee")} />}
            {sel.statut === "terminee" && (
              <BoutonAction
                libelle="Valider l’installation"
                confirmation={sel.type === "pose" ? `Passer le dossier en « Installation validé » dans Airtable ?${!sel.photos_certificall || sel.docs === 0 ? " Le poseur n’a pas encore déclaré ses photos Certificall et documents." : ""}` : undefined}
                action={changerStatut.bind(null, sel.id, "validee")}
              />
            )}
            {sel.bon ? <Link className="bouton secondaire" style={{ height: 32, fontSize: 12, padding: "0 10px" }} href={`/impression/bon/${sel.bon_id}`} target="_blank">Bon {sel.bon}</Link>
              : <BoutonAction secondaire libelle="Créer le bon de commande" action={creerBon.bind(null, sel.id)} />}
            {sel.statut !== "validee" && <BoutonAction secondaire libelle="Annuler l’intervention" confirmation="Annuler ? La date restera dans Airtable." action={changerStatut.bind(null, sel.id, "annulee")} />}
          </div>

          {sel.statut === "planifiee" && (
            <Formulaire action={deplacer.bind(null, sel.id)} bouton="Déplacer">
              <label style={styleEtiquette}>Nouvelle date<input type="date" name="date_debut" style={styleChamp} defaultValue={sel.debut} /></label>
              <label style={styleEtiquette}>
                Poseur
                <select name="poseur_id" style={styleChamp} defaultValue={sel.poseur_id ?? ""}>
                  {poseurs.map((p) => <option key={p.id} value={p.id}>{p.entreprise}</option>)}
                </select>
              </label>
            </Formulaire>
          )}
        </section>
      )}

      <section className="carte" aria-labelledby="t-apl" style={{ padding: "18px 8px 4px" }}>
        <div style={{ padding: "0 14px", display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "space-between", alignItems: "center" }}>
          <h2 id="t-apl">À planifier ({aPlanifier.length}{aPlanifier.length === 60 ? "+" : ""})</h2>
          <Puces actif={sp.famille ?? null} lien={(v) => q({ famille: v ?? undefined, i: undefined })} options={[{ valeur: null, libelle: "Tous" }, ...Object.entries(LIBELLES_FAMILLES).map(([v, l]) => ({ valeur: v, libelle: l }))]} />
        </div>
        <div className="defile">
          <table className="tableau" style={{ minWidth: 900, marginTop: 8 }}>
            <thead><tr><th>Client</th><th>Produit</th><th>Lieu</th><th>Quantités</th><th>Durée</th><th>Date Airtable</th><th className="nombre">Prime HT</th><th></th></tr></thead>
            <tbody>
              {aPlanifier.map((d) => (
                <tr key={d.airtable_id}>
                  <td style={{ fontWeight: 700, color: "var(--bleu)" }}>{d.client}{d.vt && <div className="note">VT planifiée</div>}</td>
                  <td>{LIBELLES_FAMILLES[d.famille ?? ""] ?? d.famille}</td>
                  <td>{d.ville} ({d.departement})</td>
                  <td>{d.famille === "AERO" ? `${fmtNombre(d.qte_aero)} aéros · ${fmtNombre(d.qte_destrat)} destrats` : d.famille === "LED" ? `${fmtNombre(d.qte_led)} LED` : d.famille === "VENTILATEUR" ? `${fmtNombre(d.qte_produit_1)} ventilateurs` : d.famille === "DESTRAT" ? `${fmtNombre(d.qte_destrat)} destrats` : `${fmtNombre(d.surface_m2)} m²`}</td>
                  <td>{dureePose(d)} j</td>
                  <td>{d.date_installation ? (d.date_installation < aujourdhui ? <Badge type="haute">{fmtDate(d.date_installation)} (passée)</Badge> : fmtDate(d.date_installation)) : "—"}</td>
                  <td className="nombre">{fmtEuros(d.prime ? Number(d.prime) : null)}</td>
                  <td><Link className="bouton" style={{ height: 32, fontSize: 12, padding: "0 12px" }} href={q({ planifier: d.airtable_id, i: undefined })}>Planifier</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
