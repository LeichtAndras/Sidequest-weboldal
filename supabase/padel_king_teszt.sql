-- =====================================================================
-- Padel King drop teszt (2026-11-27). A supabase/padel_king.sql UTAN.
-- MEG NEM FUTOTT: a user OK-ja utan.
--
-- A. Teszt: EGY tranzakcio, a vegen ROLLBACK, igy semmi nem marad utana
--    (igenyles, beváltás, PK- sorszam, keret). A valodi fuggvenyeket hivja
--    egy ideiglenes tesztfiok neveben (a tranzakcioban jon letre; auth.uid() a request.jwt.claims-bol).
--    Teszt felulirasok, csak a tranzakcion belul:
--      - a beváltáshoz a drop napkorlatja ideiglenesen ki (barmelyik napon fusson)
--      - a 24 oras varakozas atugrasa: a beváltás idejet 24 oraval visszatesszuk
--    Az eredmeny egy JSON lista, lepesenkent.
--
-- B. Ellenorzes utana (csak olvas): nem maradt Padel King igenyles, a keret 20.
--
-- C. Torles, CSAK ha a weboldalon (tesztelo belepessel) valodi teszt
--    igenyles keszult: a tesztelok Padel King sorai es a PK- sorszam.
-- =====================================================================

-- A. Teszt (rollback) --------------------------------------------------
begin;

create temp table naplo (n serial, lepes text, eredmeny json) on commit drop;

-- Ideiglenes tesztfiok (tesztelo profillal): csak ebben a tranzakcioban el,
-- a vegen a ROLLBACK eltunteti. Jelszava nincs, belepni nem lehet vele.
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
values ('7e57e57e-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'padel-teszt@example.invalid', now(), now());
insert into public.profiles (id, first_name, age_16_confirmed_at, privacy_accepted_at, tesztelo)
values ('7e57e57e-0000-4000-8000-000000000001', 'Teszt', now(), now(), true);

-- Ennek a fioknak a neveben futnak a hivasok (auth.uid()), es a drop azonositoja
select set_config('request.jwt.claims',
  json_build_object('sub', '7e57e57e-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
select set_config('sq.ajanlat', id::text, true) from public.offers where nev = 'padel-king-drop-2026-11';

insert into naplo (lepes, eredmeny)
select '0. szabad igenyles elott', to_json(public.ajanlat_szabad(current_setting('sq.ajanlat')::bigint));

insert into naplo (lepes, eredmeny)
select '1. igenyles', public.drop_igenyles(current_setting('sq.ajanlat')::bigint);

insert into naplo (lepes, eredmeny)
select '2. szabad igenyles utan (20 -> 19)', to_json(public.ajanlat_szabad(current_setting('sq.ajanlat')::bigint));

insert into naplo (lepes, eredmeny)
select '3. lejarat: igenyles + 7 nap, legkesobb jan. 15.',
  (select json_build_object('igenyelve', igenyelve at time zone 'Europe/Budapest', 'lejarat', lejarat at time zone 'Europe/Budapest')
   from public.claims where user_id = auth.uid() and offer_id = current_setting('sq.ajanlat')::bigint order by igenyelve desc limit 1);

insert into naplo (lepes, eredmeny)
select '4. ujabb igenyles aktiv kod mellett (van_aktiv)', public.drop_igenyles(current_setting('sq.ajanlat')::bigint);

-- Hetfo-csutortok tiltva, pentek-vasarnap engedve: az igenyles utani 6 nap
-- deleben (a 7 napos ervenyessegen belul, igy minden het napja egyszer
-- szerepel, barmelyik napon fut), es a 8. napon mar lejart
insert into naplo (lepes, eredmeny)
select '5. beváltás az igenyles utani napokon 12:00-kor (es a 8. napon)',
  (select json_object_agg(to_char(x.t at time zone 'Europe/Budapest', 'MM-DD Dy'),
                          coalesce(public.bevaltas_tilto(o, c, x.t), 'beváltható') order by x.t)
   from public.offers o
   cross join lateral (select * from public.claims
                       where offer_id = o.id and user_id = auth.uid()
                       order by igenyelve desc limit 1) c
   cross join generate_series(1, 8) as n
   cross join lateral (select (((c.igenyelve at time zone 'Europe/Budapest')::date + n) + time '12:00')
                              at time zone 'Europe/Budapest' as t) x
   where o.id = current_setting('sq.ajanlat')::bigint and n <> 7);

-- Teszt feluliras: a napkorlat ki, hogy hetfotol csutortokig is be lehessen valtani
update public.offers set napok = null where id = current_setting('sq.ajanlat')::bigint;

insert into naplo (lepes, eredmeny)
select '7. beváltás (feluliras utan): kodkepernyo, PK- sorszam',
  public.igenyles_bevaltas((select id from public.claims where user_id = auth.uid() and offer_id = current_setting('sq.ajanlat')::bigint order by igenyelve desc limit 1));

insert into naplo (lepes, eredmeny)
select '8. ujra igenyles beváltás utan (varakozas, ujra = +24 ora)', public.drop_igenyles(current_setting('sq.ajanlat')::bigint);

-- Teszt feluliras: a beváltás 24 ora + 1 mp-cel korabban (nem kell kivarni)
update public.claims set bevaltva = bevaltva - interval '24 hours 1 second'
where user_id = auth.uid() and offer_id = current_setting('sq.ajanlat')::bigint and bevaltva is not null;

insert into naplo (lepes, eredmeny)
select '9. ujra igenyles 24 ora utan (ok)', public.drop_igenyles(current_setting('sq.ajanlat')::bigint);

insert into naplo (lepes, eredmeny)
select '10. szabad (20 - 1 beváltott - 1 aktiv = 18)', to_json(public.ajanlat_szabad(current_setting('sq.ajanlat')::bigint));

-- A statisztika es az admin CSV ugyanebbol a tablabol olvas (partner, beváltás ideje)
insert into naplo (lepes, eredmeny)
select '11. statisztika / admin CSV sorai',
  (select json_agg(json_build_object('kod', coalesce(c.kod, c.rovid_kod), 'tipus', c.tipus, 'partner', c.partner_slug,
                                     'beváltva', to_char(c.bevaltva at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI')))
   from public.claims c where c.partner_slug = 'padel-king-savoya' and c.bevaltva is not null);

select json_agg(json_build_object('lepes', lepes, 'eredmeny', eredmeny) order by n) as teszt from naplo;

rollback;

-- B. Ellenorzes utana (csak olvas) ------------------------------------
-- select json_build_object(
--   'padel_igenyles', (select count(*) from public.claims where partner_slug = 'padel-king-savoya'),
--   'szabad', (select public.ajanlat_szabad(id) from public.offers where nev = 'padel-king-drop-2026-11'),
--   'pk_sorszam', (select utolso from public.bevaltas_szamlalo where partner_slug = 'padel-king-savoya')
-- ) as utana;

-- C. Torles (csak valodi weboldalas teszt utan, a user OK-javal) -------
-- delete from public.claims c using public.profiles p
-- where p.id = c.user_id and p.tesztelo and c.partner_slug = 'padel-king-savoya';
-- delete from public.bevaltas_szamlalo
-- where partner_slug = 'padel-king-savoya'
--   and not exists (select 1 from public.claims where partner_slug = 'padel-king-savoya');
