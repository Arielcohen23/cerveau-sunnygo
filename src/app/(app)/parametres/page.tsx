import { Formulaire } from "@/components/Formulaire";
import { Entete, Puces, styleChamp, styleEtiquette } from "@/components/ui";
import { requete } from "@/lib/db";
import { utilisateurCourant } from "@/lib/supabase/server";
import { majArticle, majCouts, majFamille, majTarif } from "./reglages";
import { Utilisateurs, type LigneUtilisateur } from "./Utilisateurs";

const ONGLETS = [
  { valeur: null, libelle: "Utilisateurs" },
  { valeur: "rendements", libelle: "Rendements et encaissement" },
  { valeur: "articles", libelle: "Articles et délais" },
  { valeur: "tarifs", libelle: "Tarifs poseurs" },
  { valeur: "couts", libelle: "Coûts de revient" },
  { valeur: "journal", libelle: "Journal" },
];

const LIBELLES_COUTS: Record<string, string> = {
  aero_achat_usd: "Aérotherme : achat ($)", aero_transport: "Aérotherme : transport Chine (€)", aero_pose: "Aérotherme : pose (€)", aero_materiel_elec: "Aérotherme : matériel électrique (€)",
  destrat_achat: "Destrat : achat (€)", destrat_pose: "Destrat : pose (€)", vt: "Visite technique (€ / chantier)", nacelle_chantier: "Nacelle (€ / chantier aéro)",
  led_achat: "LED : achat (€)", led_pose_agri: "LED : pose agricole (€)", led_pose_tertiaire: "LED : pose tertiaire (€)", led_nacelle_tertiaire: "LED : nacelle tertiaire (€ / chantier)",
  ventilateur_cout: "Ventilateur + variateur (€)", ventilateur_pose: "Ventilateur : pose (€)", thermitube_achat_m2: "Thermitube : matériel (€ / m²)", thermitube_pose_m2: "Thermitube : pose (€ / m²)",
  vmc_achat_m2: "VMC : matériel (€ / m²)", vmc_pose_m2: "VMC : pose (€ / m²)", vmc_transport: "VMC : transport Enerton (€ / chantier)",
};

export default async function Parametres({ searchParams }: { searchParams: Promise<{ onglet?: string }> }) {
  const { onglet } = await searchParams;
  const moi = await utilisateurCourant();
  if (moi?.role !== "direction") return <Entete titre="Paramètres" surTitre="Cette page est réservée à la direction." />;

  let contenu: React.ReactNode = null;
  if (!onglet) {
    const [lignes, poseurs] = await Promise.all([
      requete<LigneUtilisateur>(
        `select u.identifiant, u.nom, u.email, u.role::text role, u.actif, p.entreprise poseur
         from utilisateurs u left join poseurs p on p.id = u.poseur_id
         order by u.actif desc, case u.role when 'direction' then 0 when 'technique' then 1 when 'admin' then 2 else 3 end, u.nom`,
      ),
      requete<{ id: string; entreprise: string }>("select id::text, entreprise from poseurs where statut <> 'indisponible' order by entreprise"),
    ]);
    contenu = <Utilisateurs lignes={lignes} poseurs={poseurs} moi={moi.identifiant} />;
  } else if (onglet === "rendements") {
    const familles = await requete<{ code: string; libelle: string; jours: number | null; delai: number; responsable: string | null; unite: string }>(
      "select code, libelle, jours_par_unite::float jours, delai_encaissement_j delai, responsable_commande responsable, unite_pose unite from familles order by libelle",
    );
    contenu = (
      <section className="carte" aria-label="Rendements">
        <p className="note" style={{ marginTop: 0 }}>Rendement d’une équipe par jour (sert au planning et aux projections de stock) et délai entre la fin de pose et l’encaissement de la prime.</p>
        {familles.map((f) => (
          <Formulaire key={f.code} action={majFamille.bind(null, f.code)} bouton="Enregistrer" style={{ padding: "12px 0", borderTop: "1px solid var(--ligne-2)" }}>
            <div style={{ flex: "1 1 200px", fontWeight: 700, alignSelf: "center" }}>{f.libelle}</div>
            <label style={styleEtiquette}>{f.unite === "m2" ? "m² posés par jour" : "Unités posées par jour"}<input name="par_jour" inputMode="decimal" style={styleChamp} defaultValue={f.jours ? Math.round((1 / f.jours) * 100) / 100 : ""} /></label>
            <label style={styleEtiquette}>Encaissement (jours après pose)<input name="delai_encaissement_j" inputMode="numeric" style={styleChamp} defaultValue={f.delai} /></label>
            <label style={styleEtiquette}>Responsable des commandes<select name="responsable" style={styleChamp} defaultValue={f.responsable ?? ""}><option value="">—</option><option>Andy</option><option>Ariel</option><option>Sofiane</option></select></label>
          </Formulaire>
        ))}
      </section>
    );
  } else if (onglet === "articles") {
    const articles = await requete<{ id: string; libelle: string; devise: string; prix: string | null; fab: number; transport: number; douane: number; lot: number | null; securite: number }>(
      `select id::text, libelle, devise, prix_achat::text prix, coalesce(delai_fabrication_j,0) fab, coalesce(delai_transport_j,0) transport,
              coalesce(delai_douane_j,0) douane, taille_lot lot, coalesce(stock_securite,0) securite from references_articles order by libelle`,
    );
    contenu = (
      <section className="carte" aria-label="Articles">
        <p className="note" style={{ marginTop: 0 }}>Les délais servent à calculer la date limite de commande (rupture − fabrication − transport − douane).</p>
        {articles.map((a) => (
          <Formulaire key={a.id} action={majArticle.bind(null, a.id)} bouton="Enregistrer" style={{ padding: "12px 0", borderTop: "1px solid var(--ligne-2)" }}>
            <div style={{ flex: "1 1 220px", fontWeight: 700, alignSelf: "center" }}>{a.libelle}</div>
            <label style={{ ...styleEtiquette, flex: "0 1 120px" }}>Prix ({a.devise})<input name="prix_achat" inputMode="decimal" style={styleChamp} defaultValue={a.prix ?? ""} /></label>
            <label style={{ ...styleEtiquette, flex: "0 1 110px" }}>Fabrication (j)<input name="delai_fabrication_j" inputMode="numeric" style={styleChamp} defaultValue={a.fab} /></label>
            <label style={{ ...styleEtiquette, flex: "0 1 110px" }}>Transport (j)<input name="delai_transport_j" inputMode="numeric" style={styleChamp} defaultValue={a.transport} /></label>
            <label style={{ ...styleEtiquette, flex: "0 1 110px" }}>Douane (j)<input name="delai_douane_j" inputMode="numeric" style={styleChamp} defaultValue={a.douane} /></label>
            <label style={{ ...styleEtiquette, flex: "0 1 110px" }}>Lot<input name="taille_lot" inputMode="numeric" style={styleChamp} defaultValue={a.lot ?? ""} /></label>
            <label style={{ ...styleEtiquette, flex: "0 1 120px" }}>Stock de sécurité<input name="stock_securite" inputMode="numeric" style={styleChamp} defaultValue={a.securite} /></label>
          </Formulaire>
        ))}
      </section>
    );
  } else if (onglet === "tarifs") {
    const tarifs = await requete<{ id: string; libelle: string; unite: string; prix: string; poseur: string | null }>(
      "select t.id::text, t.libelle, t.unite, t.prix_ht::text prix, p.entreprise poseur from tarifs_poseurs t left join poseurs p on p.id = t.poseur_id order by p.entreprise nulls first, t.libelle",
    );
    contenu = (
      <section className="carte" aria-label="Tarifs poseurs">
        <p className="note" style={{ marginTop: 0 }}>Grille SunnyGo (Annexe 1 des contrats, déplacement inclus) : utilisée pour les bons de commande.</p>
        {tarifs.map((t) => (
          <Formulaire key={t.id} action={majTarif.bind(null, t.id)} bouton="Enregistrer" style={{ padding: "10px 0", borderTop: "1px solid var(--ligne-2)" }}>
            <div style={{ flex: "2 1 260px", fontWeight: 700, alignSelf: "center" }}>{t.libelle}{t.poseur && <span className="note"> — {t.poseur}</span>}</div>
            <label style={{ ...styleEtiquette, flex: "0 1 160px" }}>Prix HT ({t.unite === "piece" ? "€ / unité" : t.unite === "m2" ? "€ / m²" : "€ / chantier"})<input name="prix_ht" inputMode="decimal" style={styleChamp} defaultValue={t.prix} /></label>
          </Formulaire>
        ))}
      </section>
    );
  } else if (onglet === "couts") {
    const [p] = await requete<{ valeur: Record<string, number | null> }>("select valeur from parametres where cle = 'couts'");
    contenu = (
      <section className="carte" aria-label="Coûts de revient">
        <p className="note" style={{ marginTop: 0 }}>Utilisés par la Rentabilité. Laissez vide un coût inconnu : il sera signalé.</p>
        <Formulaire action={majCouts} bouton="Enregistrer les coûts">
          {Object.entries(p?.valeur ?? {}).map(([k, v]) => (
            <label key={k} style={{ ...styleEtiquette, flex: "1 1 240px" }}>{LIBELLES_COUTS[k] ?? k}<input name={k} inputMode="decimal" style={styleChamp} defaultValue={v ?? ""} /></label>
          ))}
        </Formulaire>
      </section>
    );
  } else if (onglet === "journal") {
    const j = await requete<{ quand: string; qui: string | null; action: string; objet: string | null; apres: unknown }>(
      `select to_char(j.quand at time zone 'Europe/Paris','DD/MM/YYYY HH24:MI') quand, u.nom qui, j.action, coalesce(j.objet_type,'') || ' ' || coalesce(j.objet_id,'') objet, j.apres
       from journal j left join utilisateurs u on u.id = j.qui order by j.id desc limit 200`,
    );
    contenu = (
      <section className="carte defile" style={{ padding: "8px 8px 4px" }} aria-label="Journal">
        <table className="tableau" style={{ minWidth: 800 }}>
          <thead><tr><th>Quand</th><th>Qui</th><th>Action</th><th>Détail</th></tr></thead>
          <tbody>
            {j.map((l, i) => (
              <tr key={i}><td style={{ whiteSpace: "nowrap" }}>{l.quand}</td><td>{l.qui ?? "Cerveau"}</td><td>{l.action.replace(/_/g, " ")}</td>
                <td className="note" style={{ maxWidth: 520, overflow: "hidden", textOverflow: "ellipsis" }}>{JSON.stringify(l.apres)?.slice(0, 220)}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
    );
  }

  return (
    <>
      <Entete surTitre="Comptes, règles de calcul et traçabilité · réservé à la direction" titre="Paramètres" />
      <Puces actif={onglet ?? null} lien={(v) => (v ? `?onglet=${v}` : "/parametres")} options={ONGLETS} />
      {contenu}
    </>
  );
}
