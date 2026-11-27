-- =====================================================================
-- Padel King drop teszt (2026-11-27). A supabase/padel_king.sql UTAN.
-- MEG NEM FUTOTT: a user OK-ja utan.
--
-- A. Teszt: EGY tranzakcio, a vegen ROLLBACK, igy semmi nem marad utana
--    (igenyles, beváltás, PK- sorszam, keret). A valodi fuggvenyeket hivja
--    az elso tesztelo fiok neveben (auth.uid() a request.jwt.claims-bol).
--    Teszt felulirasok, csak a tranzakcion belul:
--      - hetkoznap a beváltáshoz a drop napkorlatja ideiglenesen ki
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

-- Az elso tesztelo fiok, es a drop azonositoja
select set_config('request.jwt.claims', json_build_object('sub', id::text, 'role', 'authenticated')::text, true)
from public.profiles where tesztelo order by id limit 1;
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

-- Hetkoznap tiltva, hetvege engedve (rogzitett idopontokkal, barmelyik napon fut)
insert into naplo (lepes, eredmeny)
select '5. beváltás: pentek dec. 4. / szombat dec. 5. / vasarnap dec. 6.',
  (select json_build_object(
     'pentek', coalesce(public.bevaltas_tilto(o, c, '2026-12-04 12:00 Europe/Budapest'), 'beváltható'),
     'szombat', coalesce(public.bevaltas_tilto(o, c, '2026-12-05 12:00 Europe/Budapest'), 'beváltható'),
     'vasarnap', coalesce(public.bevaltas_tilto(o, c, '2026-12-06 12:00 Europe/Budapest'), 'beváltható'),
     'jan_16_szombat', coalesce(public.bevaltas_tilto(o, c, '2027-01-16 12:00 Europe/Budapest'), 'beváltható'))
   from public.offers o
   join public.claims c on c.offer_id = o.id
   where o.id = current_setting('sq.ajanlat')::bigint and c.user_id = auth.uid()
   order by c.igenyelve desc limit 1);

insert into naplo (lepes, eredmeny)
select '6. beváltás most (hetkoznap: ma_nem_ervenyes)',
  public.igenyles_bevaltas((select id from public.claims where user_id = auth.uid() and offer_id = current_setting('sq.ajanlat')::bigint order by igenyelve desc limit 1));

-- Teszt feluliras: a napkorlat ki, hogy hetkoznap is be lehessen valtani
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
