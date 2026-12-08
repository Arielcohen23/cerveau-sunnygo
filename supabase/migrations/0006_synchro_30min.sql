-- 0006 — Synchro Airtable toutes les 30 minutes en journée (demande d'Andy du 08/12/2026)
-- Le planificateur de Supabase (pg_cron) appelle /api/synchro avec un jeton interne,
-- stocké uniquement dans la base (jamais dans le code ni dans le navigateur).
-- La tâche Vercel de 6 h reste en place en secours.

insert into parametres (cle, valeur, libelle)
values ('jeton_synchro', to_jsonb(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')), 'Jeton interne du planificateur de synchro')
on conflict (cle) do nothing;

do $$
begin
  create extension if not exists pg_net with schema extensions;
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'cerveau-synchro';
  -- Heures en UTC : 6 h-19 h UTC = 7 h-20 h à Paris en hiver (8 h-21 h en été).
  perform cron.schedule(
    'cerveau-synchro',
    '*/30 6-19 * * *',
    $tache$select net.http_get(
      url := 'https://cerveau-sunnygo.vercel.app/api/synchro',
      headers := jsonb_build_object('Authorization', 'Bearer ' || (select valeur #>> '{}' from public.parametres where cle = 'jeton_synchro')),
      timeout_milliseconds := 300000
    )$tache$
  );
exception when others then
  -- Sans pg_cron (base locale de développement) : rien de bloquant, la synchro quotidienne Vercel reste active.
  raise notice 'Planificateur de synchro non installé : %', sqlerrm;
end $$;
