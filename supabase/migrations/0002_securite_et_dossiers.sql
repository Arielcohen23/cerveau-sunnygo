-- 0002 — Sécurité (RLS) et champs complémentaires des dossiers
--
-- Supabase expose automatiquement les tables du schéma public via son API REST.
-- On active la Row Level Security sur toutes les tables SANS politique :
-- personne ne peut lire ni écrire via l'API publique (clé anon).
-- Le Cerveau accède à la base uniquement côté serveur (connexion Postgres directe),
-- en tant que propriétaire des tables, ce qui n'est pas concerné par la RLS.

do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

-- Champs complémentaires lus dans la table Client d'Airtable
alter table dossiers add column if not exists qte_vmc               numeric;
alter table dossiers add column if not exists qte_led_reel          numeric;
alter table dossiers add column if not exists reference_produit     text;
alter table dossiers add column if not exists secteur_poseurs       text;
alter table dossiers add column if not exists date_envoi_facturation date;
alter table dossiers add column if not exists actif                 boolean not null default true;

create index if not exists dossiers_famille_idx on dossiers (famille);
create index if not exists dossiers_departement_idx on dossiers (departement);
create index if not exists dossiers_statut_finalisation_idx on dossiers (statut_finalisation);
