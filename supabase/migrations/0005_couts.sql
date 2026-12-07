-- 0005 — Coûts de revient de référence (validés par Andy le 05/12/2026), modifiables dans Paramètres.
-- null = coût inconnu (signalé à l'écran).
insert into parametres (cle, valeur, libelle) values (
  'couts',
  '{
    "aero_achat_usd": 800, "aero_transport": 175, "aero_pose": 450, "aero_materiel_elec": 250,
    "destrat_achat": null, "destrat_pose": 300,
    "vt": 150, "nacelle_chantier": 500,
    "led_achat": 16.5, "led_pose_agri": 18, "led_pose_tertiaire": 21, "led_nacelle_tertiaire": 1000,
    "ventilateur_cout": 1443, "ventilateur_pose": 250,
    "thermitube_achat_m2": null, "thermitube_pose_m2": 0.40,
    "vmc_achat_m2": null, "vmc_pose_m2": 1.00, "vmc_transport": 1000
  }',
  'Coûts de revient de référence (€ HT)'
) on conflict (cle) do nothing;
