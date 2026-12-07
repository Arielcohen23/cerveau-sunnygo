import Link from "next/link";
import { Entete } from "@/components/ui";
import { analysesDuJour } from "@/lib/analyses";
import { Assistant } from "./Assistant";

export default async function Cerveau() {
  const analyses = await analysesDuJour();
  return (
    <>
      <Entete surTitre="Analyses automatiques et assistant, sur les données à jour du Cerveau" titre="Cerveau intelligent" />
      <div className="ligne-flex">
        <section className="carte" aria-labelledby="t-assist" style={{ flexGrow: 3 }}>
          <h2 id="t-assist" style={{ marginBottom: 12 }}>Poser une question</h2>
          <Assistant actif={!!process.env.ANTHROPIC_API_KEY} />
        </section>
        <section className="carte" aria-labelledby="t-ana" style={{ flexGrow: 2 }}>
          <h2 id="t-ana">Analyses du jour</h2>
          <p className="note" style={{ margin: "4px 0 6px" }}>{analyses.length} constats, recalculés à chaque affichage</p>
          {analyses.map((a, i) => (
            <div key={i} style={{ padding: "12px 0", borderTop: "1px solid var(--ligne-2)" }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: ".05em", textTransform: "uppercase", color: "var(--bleu-2)" }}>{a.type}</div>
              <div style={{ fontWeight: 700, color: "var(--bleu)", marginTop: 3 }}>{a.lien ? <Link href={a.lien} style={{ textDecoration: "none" }}>{a.titre}</Link> : a.titre}</div>
              <div className="note" style={{ marginTop: 3, lineHeight: 1.5 }}>{a.detail}</div>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
