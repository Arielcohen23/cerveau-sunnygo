/** Affiché immédiatement au clic sur un onglet, pendant que le serveur prépare la page. */
export default function Chargement() {
  return (
    <div aria-busy="true" aria-label="Chargement" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div className="squelette" style={{ width: 180, height: 14 }} />
      <div className="squelette" style={{ width: 320, height: 30 }} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
        {[0, 1, 2, 3].map((i) => <div key={i} className="squelette" style={{ flex: "1 1 180px", height: 96, borderRadius: 18 }} />)}
      </div>
      <div className="squelette" style={{ height: 320, borderRadius: 18 }} />
    </div>
  );
}
