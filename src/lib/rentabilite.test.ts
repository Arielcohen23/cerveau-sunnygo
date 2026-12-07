import { describe, expect, it } from "vitest";
import { coutTotal, postesCout, type Couts } from "./rentabilite";

const c: Couts = {
  aero_achat_usd: 800, aero_transport: 175, aero_pose: 450, aero_materiel_elec: 250,
  destrat_achat: null, destrat_pose: 300, vt: 150, nacelle_chantier: 500,
  led_achat: 16.5, led_pose_agri: 18, led_pose_tertiaire: 21, led_nacelle_tertiaire: 1000,
  ventilateur_cout: 1443, ventilateur_pose: 250, thermitube_achat_m2: null, thermitube_pose_m2: 0.4,
  vmc_achat_m2: null, vmc_pose_m2: 1, vmc_transport: 1000,
};
const vide = { type_entreprise: null, qte_aero: null, qte_destrat: null, qte_led: null, qte_produit_1: null, surface_m2: null };

describe("coût de revient", () => {
  it("aérothermes : 6 aéros sans destrat", () => {
    const r = coutTotal(postesCout({ ...vide, famille: "AERO", qte_aero: 6, qte_destrat: 0 }, c, 0.86));
    // 6 × (688 + 175 + 450 + 250) + VT 150 + nacelle 500
    expect(r.total).toBe(10028);
    expect(r.complet).toBe(true);
  });
  it("signale un coût inconnu (achat destrat)", () => {
    expect(coutTotal(postesCout({ ...vide, famille: "DESTRAT", qte_destrat: 4 }, c, 0.86)).complet).toBe(false);
  });
  it("LED agricole vs tertiaire", () => {
    expect(coutTotal(postesCout({ ...vide, famille: "LED", type_entreprise: "Agri", qte_led: 100 }, c, 0.86)).total).toBe(3450);
    expect(coutTotal(postesCout({ ...vide, famille: "LED", type_entreprise: "Bat", qte_led: 100 }, c, 0.86)).total).toBe(4750);
  });
});
