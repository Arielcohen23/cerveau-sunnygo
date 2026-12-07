import { aujourdhuiParis, etatDesStocks } from "@/lib/cerveau";
import { fmtDate, fmtNombre } from "@/lib/format";

export default async function Stocks() {
  const etats = await etatDesStocks(aujourdhuiParis());
  return (
    <>
      <header className="entete">
        <div className="sur-titre">Stock physique + réceptions prévues − poses au rythme des équipes actives</div>
        <h1>Stocks</h1>
      </header>

      {etats.map((e) => {
        const p = e.projection;
        const semaines = p.semaines.slice(0, 16);
        const max = Math.max(1, ...semaines.map((s) => s.stockDebut + s.receptions));
        return (
          <section className="carte" key={e.famille} id={e.famille} aria-labelledby={`t-${e.famille}`}>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12, alignItems: "baseline" }}>
              <h2 id={`t-${e.famille}`}>{e.libelle}</h2>
              {p.dateRupture ? (
                <span className="badge critique">Rupture le {fmtDate(p.dateRupture)}</span>
              ) : e.equipes === 0 && e.carnet > 0 ? (
                <span className="badge haute">Aucune équipe de pose</span>
              ) : (
                <span className="badge ok">Pas de rupture sur 6 mois</span>
              )}
            </div>
            <div className="grille-kpi" style={{ marginTop: 14 }}>
              <Chiffre l="En stock" v={`${fmtNombre(e.stockPhysique)} ${e.unite}`} />
              <Chiffre l="En transit" v={`${fmtNombre(e.enTransit)} ${e.unite}`} />
              <Chiffre l="À poser (carnet)" v={`${fmtNombre(e.carnet)} ${e.unite}`} />
              <Chiffre l="Équipes actives" v={String(e.equipes)} />
              <Chiffre l="À commander" v={p.quantiteACommander ? `${fmtNombre(p.quantiteACommander)} ${e.unite}` : "rien"} />
              <Chiffre
                l="Date limite de commande"
                v={p.dateLimiteCommande ? fmtDate(p.dateLimiteCommande) : "—"}
                rouge={!!p.dateLimiteCommande && p.dateLimiteCommande < aujourdhuiParis()}
              />
            </div>

            <div className="barres" role="img" aria-label={`Stock projeté semaine par semaine pour ${e.libelle}`}>
              {semaines.map((s) => (
                <div className="col" key={s.debut}>
                  <span>{fmtNombre(s.stockFin)}</span>
                  <div
                    className={`barre ${s.manque > 0 ? "rupture" : s.receptions > 0 ? "reception" : ""}`}
                    style={{ height: s.manque > 0 && s.stockFin <= 0 ? 6 : Math.max(3, Math.round((s.stockFin / max) * 150)) }}
                    title={`Semaine du ${fmtDate(s.debut)} : ${fmtNombre(s.receptions)} reçus, ${fmtNombre(s.consommation)} posés, ${fmtNombre(s.stockFin)} en fin de semaine`}
                  />
                </div>
              ))}
            </div>
            <div className="etiquettes" aria-hidden="true">
              {semaines.map((s) => <span key={s.debut}>{fmtDate(s.debut).slice(0, 5)}</span>)}
            </div>
            <p className="note" style={{ marginTop: 10 }}>
              Bleu : stock en fin de semaine · Jaune : semaine de réception · Rouge : poses bloquées faute de stock.
              {e.equipes === 0 && " Aucune équipe active : la projection ne consomme rien."}
              {p.arriveeSiCommandeAujourdhui && p.quantiteACommander > 0 &&
                ` Commandé aujourd’hui, arrivée vers le ${fmtDate(p.arriveeSiCommandeAujourdhui)}.`}
            </p>
          </section>
        );
      })}
    </>
  );
}

function Chiffre({ l, v, rouge }: { l: string; v: string; rouge?: boolean }) {
  return (
    <div className="kpi">
      <div className="libelle">{l}</div>
      <div className="valeur" style={{ fontSize: 22, color: rouge ? "var(--rouge)" : undefined }}>{v}</div>
    </div>
  );
}
