"use client";
import { useActionState, useTransition, useState } from "react";

export interface Retour {
  ok: boolean;
  message: string;
}

/** Formulaire relié à une action serveur, avec message de retour. */
export function Formulaire({
  action,
  children,
  bouton,
  style,
}: {
  action: (prev: Retour | null, form: FormData) => Promise<Retour>;
  children: React.ReactNode;
  bouton: string;
  style?: React.CSSProperties;
}) {
  const [etat, envoyer, enCours] = useActionState(action, null);
  return (
    <form action={envoyer} style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-end", ...style }}>
      {children}
      <button className="bouton" type="submit" disabled={enCours} style={{ flex: "none" }}>
        {enCours ? "Enregistrement…" : bouton}
      </button>
      {etat && (
        <p role={etat.ok ? "status" : "alert"} style={{ flexBasis: "100%", margin: 0, fontWeight: 600, color: etat.ok ? "var(--vert)" : "var(--rouge)" }}>
          {etat.message}
        </p>
      )}
    </form>
  );
}

/** Bouton qui déclenche une action serveur sans formulaire. */
export function BoutonAction({
  action,
  libelle,
  secondaire,
  confirmation,
}: {
  action: () => Promise<Retour>;
  libelle: string;
  secondaire?: boolean;
  confirmation?: string;
}) {
  const [enCours, demarrer] = useTransition();
  const [etat, setEtat] = useState<Retour | null>(null);
  const [aConfirmer, setAConfirmer] = useState(false);
  const style = { height: 32, fontSize: 12, padding: "0 10px" };
  if (confirmation && aConfirmer) {
    return (
      <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <span className="note">{confirmation}</span>
        <button className="bouton" style={style} disabled={enCours} onClick={() => demarrer(async () => { setEtat(await action()); setAConfirmer(false); })}>Confirmer</button>
        <button className="bouton secondaire" style={style} onClick={() => setAConfirmer(false)}>Annuler</button>
      </span>
    );
  }
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 4 }}>
      <button
        className={`bouton${secondaire ? " secondaire" : ""}`}
        style={style}
        disabled={enCours}
        onClick={() => (confirmation ? setAConfirmer(true) : demarrer(async () => setEtat(await action())))}
      >
        {enCours ? "…" : libelle}
      </button>
      {etat && !etat.ok && <span role="alert" style={{ fontSize: 12, color: "var(--rouge)", fontWeight: 600 }}>{etat.message}</span>}
    </span>
  );
}
