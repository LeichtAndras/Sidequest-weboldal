-- ROLLBACKES PRÓBA: supabase/balta_hosszabbitas.sql. Ideiglenes próba
-- felhasználó új igényléssel (a szabad helyre); a végén rollback.
begin;
-- =====================================================================
-- Baltadobálás 50% üdvözlő ajándék meghosszabbítása, 2026-12-03. MEG NEM
-- FUTOTT: előtte rollbackes próba (supabase/balta_hosszabbitas_proba.sql),
-- éles csak OK után, MA 23:59 ELŐTT (utána a mostani igénylések lejártak).
--
--   1. Ajánlat (baltadobalas-welcome-2026-11): beváltható és igényelhető
--      2026-12-10 23:59:59-ig. A napok maradnak hétfőtől csütörtökig, így a
--      beváltás nov. 30. - dec. 3. és dec. 7-10. között megy, dec. 4-6. nem
--      (a szerver bevaltas_tilto() a napokat nézi). Keret: 10 összesen, marad.
--   2. Az aktív (be nem váltott, vissza nem adott, még le nem járt)
--      igénylések lejárata: 2026-12-10 23:59:59. A beváltott és a
--      visszaadott marad. Az új igénylés lejárata is dec. 10. (welcome_valasztas:
--      least(..., bevalthato_ig)).
-- A Sheet a következő óránkénti frissítéskor mutatja az új lejáratot.
-- Többször is lefuttatható.
-- =====================================================================

update public.offers
set bevalthato_ig = timestamptz '2026-12-10 23:59:59 Europe/Budapest',
    igenyelheto_ig = timestamptz '2026-12-10 23:59:59 Europe/Budapest'
where nev = 'baltadobalas-welcome-2026-11';

update public.claims c
set lejarat = timestamptz '2026-12-10 23:59:59 Europe/Budapest'
from public.offers o
where o.id = c.offer_id
  and o.nev = 'baltadobalas-welcome-2026-11'
  and c.bevaltva is null
  and c.visszaadva is null
  and c.lejarat > now()
  and c.lejarat < timestamptz '2026-12-10 23:59:59 Europe/Budapest';

-- Ellenőrzés (csak olvas)
select json_build_object(
  'ajanlat', (select json_build_object(
      'bevalthato_ig', to_char(bevalthato_ig at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'),
      'igenyelheto_ig', to_char(igenyelheto_ig at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'),
      'napok', napok, 'keret', keret, 'szabad', public.ajanlat_szabad(id))
    from public.offers where nev = 'baltadobalas-welcome-2026-11'),
  'igenylesek', (select json_agg(json_build_object('kod', c.rovid_kod,
      'lejarat', to_char(c.lejarat at time zone 'Europe/Budapest', 'MM-DD HH24:MI'),
      'allapot', case when c.visszaadva is not null then 'visszaadva' when c.bevaltva is not null then 'beváltva' else 'igényelve' end)
      order by c.igenyelve)
    from public.claims c join public.offers o on o.id = c.offer_id where o.nev = 'baltadobalas-welcome-2026-11')
) as balta_hosszabbitas;

-- ===== Ellenőrzés =====
create temp table t on commit drop as select gen_random_uuid() as uid;
create temp table eredmeny (n integer, v json) on commit drop;
grant select on t to authenticated;
grant insert on eredmeny to authenticated;
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
select uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'proba-' || left(uid::text, 8) || '@example.com', now(), now() from t;
insert into public.profiles (id, first_name, age_16_confirmed_at, privacy_accepted_at)
select uid, 'Próba', now(), now() from t on conflict (id) do update set first_name = excluded.first_name;
-- Új igénylés a szabad helyre (a böngésző szerepében)
select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into eredmeny select 1, public.welcome_valasztas(25);
reset role;

-- Beváltható-e a napokon (egy aktív igénylésen, a szerver szabályával)
create temp table napok on commit drop as
select d.nap, public.bevaltas_tilto(o, c, d.ido) as tilto
from public.offers o
join public.claims c on c.offer_id = o.id and c.rovid_kod = 'RTVZ'
cross join (values
  ('csü dec. 3. 20:00', timestamptz '2026-12-03 20:00 Europe/Budapest'),
  ('pé dec. 4. 12:00', timestamptz '2026-12-04 12:00 Europe/Budapest'),
  ('szo dec. 5. 12:00', timestamptz '2026-12-05 12:00 Europe/Budapest'),
  ('va dec. 6. 12:00', timestamptz '2026-12-06 12:00 Europe/Budapest'),
  ('hé dec. 7. 12:00', timestamptz '2026-12-07 12:00 Europe/Budapest'),
  ('csü dec. 10. 23:00', timestamptz '2026-12-10 23:00 Europe/Budapest'),
  ('pé dec. 11. 12:00', timestamptz '2026-12-11 12:00 Europe/Budapest')
) as d(nap, ido)
where o.id = 25;

select json_build_object(
  'uj_igenyles', (select json_build_object('statusz', v->>'statusz', 'lejarat', to_char((v->>'lejarat')::timestamptz at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI')) from eredmeny where n = 1),
  'szabad_utana', public.ajanlat_szabad(25),
  'napok', (select json_object_agg(nap, coalesce(tilto, 'BEVÁLTHATÓ')) from napok),
  'aktiv_lejarat', (select json_agg(c.rovid_kod || ' ' || to_char(c.lejarat at time zone 'Europe/Budapest', 'MM-DD HH24:MI') order by c.igenyelve)
     from public.claims c join public.profiles p on p.id = c.user_id where c.offer_id = 25 and c.bevaltva is null and c.visszaadva is null and p.first_name <> 'Próba'),
  'bevaltott_es_visszaadott', (select json_agg(c.rovid_kod || ' ' || to_char(c.lejarat at time zone 'Europe/Budapest', 'MM-DD HH24:MI') order by c.igenyelve)
     from public.claims c where c.offer_id = 25 and (c.bevaltva is not null or c.visszaadva is not null)),
  'automatikus_emlekezteto_dec8', (select count(*) from json_array_elements((select public.emlekezteto_kovetkezo((select public.export_token_uj('emlekezteto')), null, 50, timestamptz '2026-12-08 08:25 Europe/Budapest'))->'lista') x
     where x->>'partner' = 'Baltadobálás' and x->>'keresztnev' <> 'Próba')
) as proba;
rollback;
