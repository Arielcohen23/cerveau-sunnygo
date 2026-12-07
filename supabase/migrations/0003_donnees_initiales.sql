-- 0003 — Données de départ communiquées par Andy (questionnaire du 05/12/2026)
-- Toutes les valeurs « estimées » sont à confirmer par un inventaire ou une facture.

-- Les LED extérieures ne font pas partie du périmètre (seule la LED intérieure 250 W est suivie).
update familles set type_produit_airtable = '{"LED INTÉRIEUR"}' where code = 'LED';
update familles set type_produit_airtable = '{"VMC DOUBLE FLUX POUR SERRE"}' where code = 'VMC';

insert into fournisseurs (nom, pays, notes) values
  ('Fournisseur aérothermes Chine', 'Chine', 'Paiement 30 % à la commande, 70 % avant expédition. Transport train ~30 j.'),
  ('Fournisseur ventilateurs Chine', 'Chine', 'Fabrication 10 j + train 30 j.'),
  ('Heshilighting', 'Chine', 'LED 250 W — dernière commande Chine, maritime.'),
  ('Enerton', 'France', 'Destratificateurs et VMC double flux.'),
  ('Amiel Groupe', 'France', 'Destratificateurs.'),
  ('Exeltec', 'France', 'Destratificateurs.'),
  ('Éco Négoce', 'France', 'Thermitube, rouleaux de 100 m.'),
  ('Agera', 'France', 'Matériel électrique.'),
  ('Rexel', 'France', 'Matériel électrique.')
on conflict (nom) do nothing;

insert into references_articles
  (code, libelle, famille, fournisseur_id, unite_stock, prix_achat, devise, transport_unitaire_eur,
   delai_fabrication_j, delai_transport_j, delai_douane_j, taille_lot)
values
  ('AERO-THALEOS', 'Aérotherme eau chaude Thaleos', 'AERO', null, 'piece', null, 'EUR', null, 0, 0, 0, null),
  ('AERO-ELEC', 'Aérotherme électrique', 'AERO',
     (select id from fournisseurs where nom = 'Fournisseur aérothermes Chine'), 'piece', 800, 'USD', 175, 30, 30, 4, 240),
  ('DESTRAT', 'Destratificateur', 'DESTRAT', (select id from fournisseurs where nom = 'Enerton'),
     'piece', null, 'EUR', null, 0, 7, 0, null),
  ('VENT-7.5', 'Ventilateur 7,5 kW + variateur', 'VENTILATEUR',
     (select id from fournisseurs where nom = 'Fournisseur ventilateurs Chine'), 'piece', 568, 'EUR', null, 10, 30, 4, null),
  ('VENT-18.5', 'Ventilateur 18,5 kW + variateur', 'VENTILATEUR',
     (select id from fournisseurs where nom = 'Fournisseur ventilateurs Chine'), 'piece', 1443, 'EUR', null, 10, 30, 4, null),
  ('LED-250W', 'Luminaire LED 250 W', 'LED', null, 'piece', 16.5, 'EUR', null, 0, 7, 0, null),
  ('THERMITUBE-100M', 'Thermitube, rouleau de 100 m', 'THERMITUBE',
     (select id from fournisseurs where nom = 'Éco Négoce'), 'rouleau_100m', null, 'EUR', null, 0, 7, 0, null)
on conflict (code) do nothing;

insert into lieux_stockage (nom, type, adresse) values
  ('Dépôt principal', 'depot', null),
  ('Stock chez Mathieu (47)', 'poseur', '19 avenue Bagnara Arsa, 47110 Sainte-Livrade-sur-Lot');

-- Inventaire de départ
insert into mouvements_stock (article_id, lieu_id, type, quantite, date, commentaire)
select a.id, l.id, 'inventaire', v.q, date '2026-12-05', v.c
from (values
  ('AERO-THALEOS', 'Dépôt principal', 50, 'Stock réel déclaré par Andy le 05/12/2026'),
  ('LED-250W', 'Stock chez Mathieu (47)', 600, 'Estimation : « il doit rester 600 LED chez Mathieu » — à inventorier'),
  ('THERMITUBE-100M', 'Dépôt principal', 430, 'Estimation : 600 rouleaux reçus, ~170 posés — à inventorier')
) as v(code, lieu, q, c)
join references_articles a on a.code = v.code
join lieux_stockage l on l.nom = v.lieu;

-- Commandes en cours
with c as (
  insert into commandes (numero, fournisseur_id, pays_origine, devise, taux_change, mode_transport, statut,
    date_fin_fabrication, date_expedition_prevue, date_arrivee_prevue, date_livraison_depot, date_confirmee, notes)
  values (
    'CN-AERO-120', (select id from fournisseurs where nom = 'Fournisseur aérothermes Chine'), 'Chine', 'USD', 0.86,
    'Train', 'en_fabrication', date '2026-12-08', date '2026-12-15', date '2027-01-14', date '2027-01-18', false,
    'Remplace les 65 aérothermes Mulon. Solde exceptionnel (accessoires inclus).')
  returning id
)
insert into lignes_commande (commande_id, article_id, quantite, prix_unitaire)
select c.id, a.id, 120, 800 from c, references_articles a where a.code = 'AERO-ELEC';

insert into echeances (commande_id, type, montant, devise, date_due, date_payee, responsable)
select id, v.t, v.m, 'USD', v.d, v.p, 'Andy' from commandes,
  (values ('acompte', 33249, null::date, date '2026-12-01'),
          ('solde', 83871, date '2026-12-08', null::date)) as v(t, m, d, p)
where numero = 'CN-AERO-120';

insert into echeances (commande_id, type, montant, devise, date_due, responsable)
select id, 'transport', 21000, 'EUR', date '2027-01-16', 'Andy' from commandes where numero = 'CN-AERO-120';

with c as (
  insert into commandes (numero, fournisseur_id, pays_origine, devise, mode_transport, statut,
    date_arrivee_prevue, date_livraison_depot, date_confirmee, notes)
  values ('CN-LED-6990', (select id from fournisseurs where nom = 'Heshilighting'), 'Chine', 'EUR', 'Maritime',
    'en_transit', date '2026-12-14', date '2026-12-18', false, 'Arrivée initialement prévue le 10/11 : en retard.')
  returning id
)
insert into lignes_commande (commande_id, article_id, quantite)
select c.id, a.id, 6990 from c, references_articles a where a.code = 'LED-250W';

insert into parametres values
  ('taux_usd_eur', '0.86', 'Taux de change USD → EUR (à confirmer)'),
  ('jours_ouvres_par_famille', '{"AERO": 5, "DESTRAT": 5, "LED": 5, "VENTILATEUR": 5, "THERMITUBE": 5}', 'Jours de pose par semaine')
on conflict (cle) do nothing;
