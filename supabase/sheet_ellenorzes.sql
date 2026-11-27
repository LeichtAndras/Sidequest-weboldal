-- =====================================================================
-- CSAK OLVAS: van-e mar valami, ami a beváltásokat egy Google Sheetbe viszi
-- (adatbazis webhook, trigger, idozitett feladat, HTTP bovitmeny). Semmit nem
-- modosit. Egyetlen lekerdezes, hogy a SQL szerkeszto mindent egyszerre
-- mutasson, es egy hianyzo sema (pl. nincs webhook bovitmeny) ne allitsa meg.
-- =====================================================================
select json_build_object(
  'triggerek_public', (
    select coalesce(json_agg(json_build_object('tabla', event_object_table, 'nev', trigger_name, 'mikor', action_timing || ' ' || event_manipulation, 'mit', action_statement) order by event_object_table, trigger_name), '[]'::json)
    from information_schema.triggers where event_object_schema = 'public'
  ),
  'bovitmenyek', (
    select coalesce(json_agg(extname order by extname), '[]'::json)
    from pg_extension where extname in ('pg_net', 'http', 'pg_cron', 'supabase_functions', 'wrappers')
  ),
  'webhook_tabla_van', to_regclass('supabase_functions.hooks') is not null,
  'webhookok', case when to_regclass('supabase_functions.hooks') is null then null else
    (query_to_xml('select hook_name, hook_table_id, created_at from supabase_functions.hooks order by id desc limit 20', false, true, ''))::text end,
  'cron_jobok', case when to_regclass('cron.job') is null then null else
    (query_to_xml('select jobname, schedule, command from cron.job', false, true, ''))::text end,
  'http_hivo_fuggvenyek', (
    select coalesce(json_agg(n.nspname || '.' || p.proname order by 1), '[]'::json)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.prosrc ilike '%net.http%' or p.prosrc ilike '%http_post%' or p.prosrc ilike '%google%' or p.prosrc ilike '%sheet%')
  )
) as eredmeny;
