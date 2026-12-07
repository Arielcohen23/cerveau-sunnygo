import { styleChamp, styleEtiquette } from "@/components/ui";
import { LIBELLES_FAMILLES } from "@/lib/poseurs";

export interface FichePoseur {
  entreprise: string;
  contact: string | null;
  telephone: string | null;
  email: string | null;
  adresse_depart: string | null;
  departements: string[] | null;
  familles: string[] | null;
  nb_equipes: number | null;
  statut: string;
  siren: string | null;
  forme_juridique: string | null;
  notes: string | null;
}

/** Champs du formulaire poseur (création et modification). */
export function ChampsPoseur({ p }: { p?: FichePoseur }) {
  return (
    <>
      <label style={styleEtiquette}>Entreprise<input name="entreprise" style={styleChamp} defaultValue={p?.entreprise} required /></label>
      <label style={styleEtiquette}>Contact<input name="contact" style={styleChamp} defaultValue={p?.contact ?? ""} /></label>
      <label style={styleEtiquette}>Téléphone<input name="telephone" style={styleChamp} defaultValue={p?.telephone ?? ""} /></label>
      <label style={styleEtiquette}>E-mail<input name="email" type="email" style={styleChamp} defaultValue={p?.email ?? ""} /></label>
      <label style={{ ...styleEtiquette, flexBasis: "100%" }}>Adresse de départ<input name="adresse_depart" style={styleChamp} defaultValue={p?.adresse_depart ?? ""} placeholder="Rue, code postal, ville" /></label>
      <label style={styleEtiquette}>
        Départements couverts
        <input name="departements" style={styleChamp} defaultValue={(p?.departements ?? []).join(" ")} placeholder="ex. 60 80 02 59 — vide = toute la France" />
      </label>
      <label style={{ ...styleEtiquette, flex: "0 1 120px" }}>Équipes<input name="nb_equipes" type="number" min={1} max={20} style={styleChamp} defaultValue={p?.nb_equipes ?? 1} /></label>
      <label style={styleEtiquette}>
        Statut
        <select name="statut" style={styleChamp} defaultValue={p?.statut ?? "actif"}>
          <option value="actif">Actif</option>
          <option value="recrutement">En recrutement</option>
          <option value="indisponible">Indisponible</option>
        </select>
      </label>
      <label style={styleEtiquette}>
        Forme juridique
        <select name="forme_juridique" style={styleChamp} defaultValue={p?.forme_juridique ?? ""}>
          <option value="">Non renseignée</option>
          <option value="societe">Société</option>
          <option value="ei">Entreprise individuelle</option>
          <option value="micro">Micro-entrepreneur</option>
        </select>
      </label>
      <label style={styleEtiquette}>SIREN<input name="siren" style={styleChamp} defaultValue={p?.siren ?? ""} inputMode="numeric" /></label>
      <fieldset style={{ flexBasis: "100%", border: 0, padding: 0, margin: 0 }}>
        <legend style={{ fontWeight: 600, fontSize: 14, marginBottom: 6 }}>Produits posés</legend>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
          {Object.entries(LIBELLES_FAMILLES).map(([code, lib]) => (
            <label key={code} style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
              <input type="checkbox" name={`famille_${code}`} defaultChecked={p?.familles?.includes(code)} /> {lib}
            </label>
          ))}
        </div>
      </fieldset>
      <label style={{ ...styleEtiquette, flexBasis: "100%" }}>
        Notes
        <textarea name="notes" defaultValue={p?.notes ?? ""} rows={3} style={{ ...styleChamp, height: "auto", padding: 10 }} />
      </label>
    </>
  );
}
