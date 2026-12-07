-- 0004 — Modules Poseurs, Contrats, Planning, Tâches, Trésorerie

-- Poseurs : identité administrative (pour les contrats) et forme juridique (vigilance)
alter table poseurs add column if not exists siren text;
alter table poseurs add column if not exists forme_juridique text;       -- societe, ei, micro
alter table poseurs add column if not exists cree_le timestamptz not null default now();

-- Pièces administratives des sous-traitants (Annexe 3 du contrat-cadre)
create table if not exists pieces_poseurs (
  id            uuid primary key default gen_random_uuid(),
  poseur_id     uuid not null references poseurs(id) on delete cascade,
  type          text not null,  -- kbis, urssaf, fiscale, rc_pro, decennale, habilitation, rib, etrangers
  date_document date,
  date_validite date,
  fichier       text,           -- chemin dans le stockage privé
  commentaire   text,
  depose_le     timestamptz not null default now(),
  unique (poseur_id, type)
);

-- Contrats-cadres de sous-traitance
create table if not exists contrats (
  id             uuid primary key default gen_random_uuid(),
  numero         text unique,                 -- SG-ST-AAAA-NNN
  poseur_id      uuid not null references poseurs(id),
  lots           text[] not null default '{}', -- A, B, C, D (+ lots à venir)
  statut         text not null default 'brouillon', -- brouillon, en_signature, signe, suspendu, resilie
  date_envoi     date,
  date_signature date,
  date_echeance  date,                        -- renouvellement tacite annuel
  garantie       text default 'delegation',   -- caution, delegation
  fichier        text,                        -- contrat signé (PDF) dans le stockage privé
  notes          text,
  cree_le        timestamptz not null default now()
);

-- Bons de commande par chantier (Annexe 2)
create table if not exists bons_commande (
  id               uuid primary key default gen_random_uuid(),
  numero           text unique,               -- BC-AAAA-NNN
  intervention_id  uuid references interventions(id) on delete set null,
  poseur_id        uuid not null references poseurs(id),
  dossier_airtable_id text references dossiers(airtable_id),
  lignes           jsonb not null default '[]', -- [{libelle, quantite, prix_unitaire}]
  montant_ht       numeric(12,2) not null default 0,
  statut           text not null default 'brouillon', -- brouillon, envoye, accepte, refuse
  date_emission    date,
  date_limite_reponse timestamptz,
  date_reponse     timestamptz,
  cree_le          timestamptz not null default now()
);

-- Numérotation annuelle (contrats, bons de commande)
create table if not exists compteurs (
  cle    text primary key,  -- ex. SG-ST-2026, BC-2026
  valeur integer not null default 0
);
create or replace function prochain_numero(prefixe text) returns text language plpgsql as $$
declare k text := prefixe || '-' || to_char(now() at time zone 'Europe/Paris', 'YYYY'); n integer;
begin
  insert into compteurs as c (cle, valeur) values (k, 1)
  on conflict on constraint compteurs_pkey do update set valeur = c.valeur + 1
  returning c.valeur into n;
  return k || '-' || lpad(n::text, 3, '0');
end $$;

-- Tâches (créées depuis une alerte ou à la main)
create table if not exists taches (
  id           uuid primary key default gen_random_uuid(),
  titre        text not null,
  detail       text,
  responsable  text,
  colonne      text not null default 'a_faire', -- urgent, a_faire, en_attente, fait
  echeance     date,
  alerte_id    uuid references alertes(id) on delete set null,
  objet_type   text,
  objet_id     text,
  cree_par     uuid references utilisateurs(id),
  cree_le      timestamptz not null default now(),
  fait_le      timestamptz
);

-- Interventions : infos utiles au planning
alter table interventions add column if not exists libelle text;
alter table interventions add column if not exists nacelle_necessaire boolean default true;
alter table interventions add column if not exists notes text;
alter table interventions add column if not exists ecrit_airtable_le timestamptz;
create index if not exists interventions_dates_idx on interventions (date_debut_prevue);
create index if not exists interventions_poseur_idx on interventions (poseur_id);

-- Équipes de Yoni Lévy (VMC), annoncées par Andy le 05/12/2026
insert into poseurs (entreprise, familles, statut, deplacement_national, notes)
select 'Équipes de Yoni Lévy', '{VMC}', 'actif', true, 'VMC double flux serre, matériel Enerton, chantier terminé 14 jours après livraison, 1 €/m² gaines comprises.'
where not exists (select 1 from poseurs where entreprise ilike '%yoni%');

-- Sécurité : RLS sur toutes les nouvelles tables (aucun accès par l'API publique)
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;
