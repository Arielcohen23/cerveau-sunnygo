-- =====================================================================
-- Cerveau SunnyGo — schéma de la base (Supabase / PostgreSQL)
-- Version 1 — 05/12/2026 — validé par Andy (section 8 de la doc)
--
-- Principes :
--  * Airtable (base « SunnyGo CEE », table Client) reste la source des
--    dossiers clients. Le Cerveau en garde une copie synchronisée
--    (table dossiers) et y réécrit dates et statuts.
--  * Tout le reste (stock, achats, interventions, paiements, alertes)
--    vit uniquement ici, rattaché au dossier par son identifiant Airtable.
--  * Rien n'est supprimé physiquement : colonnes archive / statut.
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- Utilisateurs et rôles
-- ---------------------------------------------------------------------
create type role_utilisateur as enum ('direction', 'technique', 'admin', 'poseur');

create table utilisateurs (
  id              uuid primary key default gen_random_uuid(),
  auth_user_id    uuid unique,                 -- lien vers auth.users (Supabase)
  identifiant     text unique not null,
  nom             text not null,
  email           text,
  role            role_utilisateur not null,
  poseur_id       uuid,                        -- renseigné si role = poseur
  actif           boolean not null default true,
  cree_le         timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Familles de produits (extensible sans toucher au code)
-- ---------------------------------------------------------------------
create table familles (
  code                    text primary key,   -- AERO, DESTRAT, VENTILATEUR, VMC, THERMITUBE, LED
  libelle                 text not null,
  type_produit_airtable   text[] not null,    -- valeurs de « Type produit » côté Client
  unite_pose              text not null,      -- 'piece', 'm2'
  jours_par_unite         numeric,            -- durée de pose par unité (aéro 0,5 ; destrat 0,25…)
  delai_encaissement_j    integer not null,   -- jours entre fin de pose et encaissement prime
  responsable_commande    text,               -- 'Ariel', 'Sofiane'
  actif                   boolean not null default true
);

insert into familles values
  ('AERO',        'Aérothermes électriques',  '{"AÉROTHERME + DESTRATIFICATEUR"}', 'piece', 0.5,       26, 'Ariel',   true),
  ('DESTRAT',     'Déstratificateurs',        '{"AÉROTHERME + DESTRATIFICATEUR","DESTRATIFICATEUR"}', 'piece', 0.25, 26, 'Sofiane', true),
  ('VENTILATEUR', 'Ventilateurs agricoles',   '{"VENTILATEUR"}',                    'piece', 0.2222,   28, 'Ariel',   true),
  ('VMC',         'VMC double flux',          '{"VMC DOUBLE FLUX POUR SERRE","VMC TERTIAIRE"}', 'm2', null, 24, 'Sofiane', true),
  ('THERMITUBE',  'Thermitube (stockage d''eau)', '{"STOCKAGE D''EAU"}',            'm2',    0.000303, 28, 'Sofiane', true),
  ('LED',         'Luminaires LED',           '{"LED INTÉRIEUR","LED EXTÉRIEUR"}',  'piece', 0.016667, 28, 'Sofiane', true);

-- ---------------------------------------------------------------------
-- Fournisseurs et références achetées
-- ---------------------------------------------------------------------
create table fournisseurs (
  id          uuid primary key default gen_random_uuid(),
  nom         text not null unique,
  pays        text,
  contact     text,
  email       text,
  telephone   text,
  notes       text
);

create table references_articles (
  id                     uuid primary key default gen_random_uuid(),
  code                   text unique not null,          -- ex. AERO-THALEOS, VENT-18.5, LED-250W
  libelle                text not null,
  famille                text references familles(code),
  fournisseur_id         uuid references fournisseurs(id),
  unite_stock            text not null default 'piece', -- piece, rouleau_100m
  prix_achat             numeric(12,2),
  devise                 text not null default 'EUR',   -- EUR, USD
  transport_unitaire_eur numeric(12,2),
  delai_fabrication_j    integer default 0,
  delai_transport_j      integer default 0,
  delai_douane_j         integer default 0,
  taille_lot             integer,                       -- 240 pour l'aéro
  stock_securite         integer default 0,
  actif                  boolean not null default true
);

-- Nomenclature : composants indispensables par article posé
create table nomenclature (
  id                  uuid primary key default gen_random_uuid(),
  article_parent_id   uuid not null references references_articles(id),
  composant_id        uuid not null references references_articles(id),
  quantite_par_unite  numeric not null default 1,
  origine             text,                     -- 'Chine', 'France'
  bloquant            boolean not null default true,
  unique (article_parent_id, composant_id)
);

-- ---------------------------------------------------------------------
-- Dossiers clients (copie synchronisée de la table Client d'Airtable)
-- ---------------------------------------------------------------------
create table dossiers (
  airtable_id            text primary key,              -- recXXXXXXXXXXXXXX
  nom_entreprise         text,
  type_produit           text,
  famille                text references familles(code),
  statut_conversion      text,
  statut_finalisation    text,
  statut_admin           text,
  statut_facturation     text,
  type_entreprise        text,                          -- agricole / tertiaire / industriel
  adresse_travaux        text,
  code_postal            text,
  ville                  text,
  departement            text generated always as (left(trim(code_postal), 2)) stored,
  latitude               double precision,
  longitude              double precision,
  surface_m2             numeric,
  qte_aero               numeric,
  qte_destrat            numeric,
  qte_produit_1          numeric,
  qte_led                numeric,
  date_signature         date,
  date_vt                timestamptz,
  date_installation      timestamptz,
  montant_prime_ht       numeric(14,2),
  chantier_id            uuid,                          -- regroupement par site
  synchro_le             timestamptz not null default now(),
  donnees_brutes         jsonb                          -- tous les champs lus, pour audit
);
create index on dossiers (famille);
create index on dossiers (statut_finalisation);
create index on dossiers (departement);

-- Chantiers = un site client qui regroupe plusieurs dossiers (aéro + destrat + LED…)
create table chantiers (
  id               uuid primary key default gen_random_uuid(),
  nom              text not null,
  adresse          text,
  code_postal      text,
  ville            text,
  latitude         double precision,
  longitude        double precision,
  statut           text not null default 'a_planifier',  -- a_planifier, planifie, en_cours, termine, bloque
  bloquants        text[],
  cree_le          timestamptz not null default now()
);
alter table dossiers add constraint dossiers_chantier_fk foreign key (chantier_id) references chantiers(id);

-- ---------------------------------------------------------------------
-- Poseurs (import initial depuis la table Installateur d'Airtable)
-- ---------------------------------------------------------------------
create table poseurs (
  id                    uuid primary key default gen_random_uuid(),
  airtable_id           text unique,                 -- id d'origine dans Installateur
  entreprise            text not null,
  contact               text,
  telephone             text,
  email                 text,
  adresse_depart        text,
  latitude              double precision,
  longitude             double precision,
  rayon_km              integer,
  departements          text[],
  deplacement_national  boolean default true,
  familles              text[],                      -- codes de familles posées
  nb_equipes            integer default 1,
  statut                text not null default 'actif', -- actif, disponible, occupe, recrutement, indisponible
  qualification_ok      boolean default false,
  fin_rc_pro            date,
  fin_decennale         date,
  note_qualite          integer,
  notes                 text
);

create table tarifs_poseurs (
  id           uuid primary key default gen_random_uuid(),
  poseur_id    uuid references poseurs(id),   -- null = grille par défaut
  famille      text references familles(code),
  libelle      text not null,                 -- ex. « Pose aéro », « VT », « LED agricole »
  unite        text not null,                 -- piece, m2, intervention
  prix_ht      numeric(10,2) not null,
  deplacement_inclus boolean default true,
  nacelle_incluse    boolean default false
);

insert into tarifs_poseurs (famille, libelle, unite, prix_ht, deplacement_inclus, nacelle_incluse) values
  ('AERO',        'Pose aérotherme',          'piece', 450,  true, false),
  ('DESTRAT',     'Pose déstratificateur',    'piece', 300,  true, false),
  ('AERO',        'Visite technique',         'intervention', 150, true, false),
  ('VENTILATEUR', 'Pose ventilateur 18,5 kW', 'piece', 250,  true, false),
  ('VENTILATEUR', 'Pose ventilateur 7,5 kW',  'piece', 100,  true, false),
  ('THERMITUBE',  'Pose Thermitube',          'm2',    0.40, true, true),
  ('VMC',         'Pose VMC (gaines incluses)','m2',   1.00, true, true),
  ('LED',         'Pose LED agricole',        'piece', 18,   true, true),
  ('LED',         'Pose LED tertiaire',       'piece', 21,   true, false);

create table indisponibilites_poseurs (
  id         uuid primary key default gen_random_uuid(),
  poseur_id  uuid not null references poseurs(id),
  du         date not null,
  au         date not null,
  motif      text
);

-- ---------------------------------------------------------------------
-- Interventions : VT, pose, SAV
-- ---------------------------------------------------------------------
create type type_intervention as enum ('vt', 'pose', 'sav');

create table interventions (
  id                     uuid primary key default gen_random_uuid(),
  chantier_id            uuid references chantiers(id),
  dossier_airtable_id    text references dossiers(airtable_id),
  type                   type_intervention not null,
  poseur_id              uuid references poseurs(id),
  date_debut_prevue      date,
  date_fin_prevue        date,
  duree_jours_calculee   numeric,
  statut                 text not null default 'a_planifier', -- a_planifier, planifiee, demarree, terminee, validee, annulee
  derogation             boolean default false,               -- confirmée malgré un prérequis manquant
  -- contrôles J-7
  destrats_commandes     boolean default false,
  materiel_elec_commande boolean default false,
  nacelle_reservee       boolean default false,
  -- retours du poseur
  demarre_le             timestamptz,
  termine_le             timestamptz,
  photos_certificall     boolean default false,
  documents_fin          text[],                              -- chemins des fichiers déposés
  facture_poseur         text,
  facture_montant_ht     numeric(12,2),
  cree_le                timestamptz not null default now()
);

create table lignes_intervention (
  id                  uuid primary key default gen_random_uuid(),
  intervention_id     uuid not null references interventions(id) on delete cascade,
  article_id          uuid references references_articles(id),
  famille             text references familles(code),
  quantite_prevue     numeric not null,
  quantite_declaree   numeric                                 -- saisie par le poseur
);

-- ---------------------------------------------------------------------
-- Commandes fournisseurs (import initial depuis la table Commande)
-- ---------------------------------------------------------------------
create table commandes (
  id                       uuid primary key default gen_random_uuid(),
  airtable_id              text unique,
  numero                   text,
  fournisseur_id           uuid references fournisseurs(id),
  pays_origine             text,
  devise                   text not null default 'EUR',
  taux_change              numeric,                  -- 1 devise = x EUR
  mode_transport           text,                     -- Train, Maritime, Aérien, Sur place
  statut                   text not null default 'a_commander',
  date_commande            date,
  date_fin_fabrication     date,
  date_controle_qualite    date,
  date_expedition_prevue   date,
  date_expedition_reelle   date,
  date_arrivee_prevue      date,
  date_arrivee_reelle      date,
  date_dedouanement        date,
  date_livraison_depot     date,
  date_confirmee           boolean default false,    -- confirmée vs estimée
  frais_transport          numeric(12,2),
  droits_douane            numeric(12,2),
  notes                    text
);

create table lignes_commande (
  id             uuid primary key default gen_random_uuid(),
  commande_id    uuid not null references commandes(id) on delete cascade,
  article_id     uuid references references_articles(id),
  quantite       numeric not null,
  prix_unitaire  numeric(12,2)
);

create table echeances (
  id            uuid primary key default gen_random_uuid(),
  commande_id   uuid references commandes(id),
  type          text not null,          -- acompte, solde, transport, douane
  montant       numeric(12,2) not null,
  devise        text not null default 'EUR',
  date_due      date,
  date_payee    date,
  responsable   text default 'Andy'
);

-- ---------------------------------------------------------------------
-- Stock
-- ---------------------------------------------------------------------
create table lieux_stockage (
  id         uuid primary key default gen_random_uuid(),
  nom        text not null,
  type       text not null default 'depot',  -- depot, poseur
  poseur_id  uuid references poseurs(id),
  adresse    text,
  capacite   text
);

create table mouvements_stock (
  id               uuid primary key default gen_random_uuid(),
  article_id       uuid not null references references_articles(id),
  lieu_id          uuid references lieux_stockage(id),
  type             text not null,     -- reception, sortie_chantier, transfert_entree, transfert_sortie, casse, inventaire
  quantite         numeric not null,  -- positif = entrée, négatif = sortie
  date             date not null default current_date,
  commande_id      uuid references commandes(id),
  intervention_id  uuid references interventions(id),
  commentaire      text,
  saisi_par        uuid references utilisateurs(id),
  saisi_le         timestamptz not null default now()
);

-- Stock physique par article et par lieu
create view v_stock_physique as
select article_id, lieu_id, sum(quantite) as quantite
from mouvements_stock
group by article_id, lieu_id;

-- ---------------------------------------------------------------------
-- Alertes, journal, paramètres
-- ---------------------------------------------------------------------
create table alertes (
  id                 uuid primary key default gen_random_uuid(),
  code_regle         text not null,           -- ex. RUPTURE_PREVUE, COMMANDE_A_LANCER, J7_MANQUANT
  cle                text unique not null,    -- anti-doublon : regle + objet
  probleme           text not null,
  cause              text,
  criticite          text not null,           -- critique, haute, moyenne, info
  date_limite        date,
  impact_operationnel text,
  impact_financier   numeric(14,2),
  solution           text,
  responsable        text,                    -- Andy, Ariel, Sofiane
  statut             text not null default 'ouverte', -- ouverte, traitee, ignoree
  objet_type         text,
  objet_id           text,
  creee_le           timestamptz not null default now(),
  traitee_le         timestamptz
);

create table journal (
  id           bigserial primary key,
  quand        timestamptz not null default now(),
  qui          uuid references utilisateurs(id),
  action       text not null,
  objet_type   text,
  objet_id     text,
  avant        jsonb,
  apres        jsonb
);

create table synchro_airtable (
  id             bigserial primary key,
  debut          timestamptz not null default now(),
  fin            timestamptz,
  sens           text not null,       -- lecture, ecriture
  lus            integer,
  ecrits         integer,
  erreurs        integer,
  detail         text
);

create table parametres (
  cle      text primary key,
  valeur   jsonb not null,
  libelle  text
);

insert into parametres values
  ('tresorerie_depart',      '{"montant": 500000, "date": "2026-12-05"}', 'Solde de trésorerie de départ'),
  ('nacelle_cout_jour',      '500',  'Coût nacelle par jour, livraison comprise'),
  ('materiel_elec_par_aero', '250',  'Matériel électrique par aérotherme (€)'),
  ('transport_vmc_chantier', '1000', 'Transport Enerton par chantier VMC (€)'),
  ('delai_commande_j7',      '7',    'Commandes destrats / élec / nacelle avant la pose (jours)'),
  ('jours_ouvres_semaine',   '5',    'Jours travaillés par semaine'),
  ('briefing_heure',         '"07:00"', 'Heure du briefing du matin'),
  ('briefing_destinataires', '{"Andy": "hello@sunnygo.fr", "Ariel": "hello@sunnygo.fr", "Sofiane": "s.bahri@sunnygo.fr"}', 'Destinataires des briefings');
