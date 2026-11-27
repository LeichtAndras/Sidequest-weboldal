-- =====================================================================
-- Limitek es meres teszt (2026-11-27), az indulas_ejfel.sql UTAN. EGY
-- tranzakcio, a vegen ROLLBACK: az ideiglenes fiokok, igenylesek,
-- beváltások, kattintasok es a szimulalt ejfel mind eltunnek.
-- MEG NEM FUTOTT: a user OK-ja utan.
--
-- A valodi fuggvenyeket hivja ideiglenes fiokok neveben (auth.uid() a
-- request.jwt.claims-bol). Ahol a datum szamit, a bevaltas_tilto() /
-- ajanlat_akcio_el() fuggvenyt kerdezi rogzitett datummal, vagy a
-- tranzakcion belul allit at egy hataridot. Az ejfelt az eles_van()
-- tranzakcion beluli feluliasa szimulalja.
-- Az eredmeny egy tablazat: eset, vart, kapott, rendben.
-- =====================================================================
begin;

create temp table e (n serial, eset text, vart text, kapott text, rendben boolean) on commit drop;
create temp table f (nev text primary key, id uuid) on commit drop;

-- Ideiglenes fiok (nem tesztelo), nevvel; az azonosito a nevbol
create function pg_temp.fiok(p_nev text) returns uuid language plpgsql as $$
declare v uuid := md5('sq-teszt-' || p_nev)::uuid;
begin
  insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
  values (v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_nev || '@example.invalid', now(), now())
  on conflict (id) do nothing;
  insert into public.profiles (id, first_name, age_16_confirmed_at, privacy_accepted_at)
  values (v, 'Teszt', now(), now()) on conflict (id) do nothing;
  insert into f values (p_nev, v) on conflict do nothing;
  return v;
end $$;
-- Ennek a fioknak a neveben (null: kijelentkezve)
create function pg_temp.mint(p_nev text) returns void language plpgsql as $$
begin
  if p_nev is null then
    perform set_config('request.jwt.claims', '', true);
  else
    perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.fiok(p_nev), 'role', 'authenticated')::text, true);
  end if;
end $$;
create function pg_temp.r(p_eset text, p_vart text, p_kapott text) returns void language sql as $$
  insert into e (eset, vart, kapott, rendben) values (p_eset, p_vart, coalesce(p_kapott, 'null'), coalesce(p_kapott, 'null') = p_vart)
$$;
create function pg_temp.st(j json) returns text language sql as $$ select j->>'statusz' $$;
create function pg_temp.of(p_nev text) returns bigint language sql as $$ select id from public.offers where nev = p_nev $$;
create function pg_temp.alap(p_slug text) returns bigint language sql as $$ select id from public.offers where partner_slug = p_slug and tipus = 'alap' and aktiv $$;
create function pg_temp.utolso(p_nev text, p_ajanlat bigint) returns uuid language sql as $$
  select c.id from public.claims c join f on f.id = c.user_id where f.nev = p_nev and c.offer_id = p_ajanlat order by c.igenyelve desc limit 1
$$;

-- A user (tesztelo) fiokja, a vegso takaritas-ellenorzeshez
-- (A user fiokja 2026-11-27 este torolve lett; a tesztelo jeloles
-- ellenorzesehez a tranzakcion belul egy ideiglenes tesztelo fiok kell.)
create temp table en (id uuid) on commit drop;

-- Az indulaskori allapot, ahogy a 23:55-os takaritas utan lesz: a tesztelok
-- (koztuk a user Pixity valasztasa) es a fiok nelkuli teszt igenylesek nelkul
delete from public.claims c using public.profiles p where p.id = c.user_id and p.tesztelo;
delete from public.claims where user_id is null and not anonim;

-- ---------------------------------------------------------------------
-- 0. Ejfel elott (valodi ido): nem tesztelonek semmi
-- ---------------------------------------------------------------------
select pg_temp.mint('elotte');
select pg_temp.r('Ejfel elott: ajandek nem tesztelonek', 'nem_elerheto', pg_temp.st(public.welcome_valasztas(pg_temp.of('baltadobalas-welcome-2026-11'))));
select pg_temp.mint(null);
select pg_temp.r('Ejfel elott: Balta 25% belepes nelkul', 'nem_elerheto', pg_temp.st(public.alap_bevaltas_anonim(pg_temp.alap('baltadobalas'))));
select pg_temp.mint('elotte');
select pg_temp.r('Ejfel elott: Padel nem tesztelonek', 'nem_elerheto', pg_temp.st(public.drop_igenyles(pg_temp.of('padel-king-drop-2026-11'))));

-- Szimulalt ejfel (csak ebben a tranzakcioban)
create or replace function public.eles_van() returns boolean language sql stable as $$ select true $$;

-- ---------------------------------------------------------------------
-- 1. Balta 50% udvozlo ajandek: 10 db
-- ---------------------------------------------------------------------
do $$
declare i int; s text; ok int := 0;
begin
  for i in 1..11 loop
    perform pg_temp.mint('b' || i);
    s := pg_temp.st(public.welcome_valasztas(pg_temp.of('baltadobalas-welcome-2026-11')));
    if s = 'ok' then ok := ok + 1; end if;
    if i = 11 then perform pg_temp.r('Balta 50%: 11. igenyles', 'elfogyott', s); end if;
  end loop;
  perform pg_temp.r('Balta 50%: sikeres igenylesek (10 db)', '10', ok::text);
end $$;

-- 2. Pixity 40%: 4 db
do $$
declare i int; s text; ok int := 0;
begin
  for i in 1..5 loop
    perform pg_temp.mint('p' || i);
    s := pg_temp.st(public.welcome_valasztas(pg_temp.of('pixity-welcome-2026-11')));
    if s = 'ok' then ok := ok + 1; end if;
    if i = 5 then perform pg_temp.r('Pixity 40%: 5. igenyles', 'elfogyott', s); end if;
  end loop;
  perform pg_temp.r('Pixity 40%: sikeres igenylesek (4 db)', '4', ok::text);
end $$;

-- 3. Fiokonkent egy ajandek
select pg_temp.mint('p1');
select pg_temp.r('Masodik ajandek ugyanannak (Pixity utan Balta)', 'mar_valasztott', pg_temp.st(public.welcome_valasztas(pg_temp.of('baltadobalas-welcome-2026-11'))));

-- 4. Pixity: 7 nap az igenylestol
select pg_temp.r('Pixity: ervenyesseg az igenylestol (nap)', '7',
  (select round(extract(epoch from (lejarat - igenyelve)) / 86400)::text from public.claims where id = pg_temp.utolso('p1', pg_temp.of('pixity-welcome-2026-11'))));
select pg_temp.r('Pixity: soha nem dec. 20. 23:59 utan', 'true',
  (select (lejarat <= timestamptz '2026-12-20 23:59:59 Europe/Budapest')::text from public.claims where id = pg_temp.utolso('p1', pg_temp.of('pixity-welcome-2026-11'))));

-- 5. Visszaadas ("Mégsem kell"): visszakerul a keretbe, ujra valaszthat
select pg_temp.mint('b1');
select pg_temp.r('Balta 50% visszaadasa', 'ok', pg_temp.st(public.visszaadas(pg_temp.utolso('b1', pg_temp.of('baltadobalas-welcome-2026-11')))));
select pg_temp.mint('b11');
select pg_temp.r('A visszaadott hely masnak (11. most mar kap)', 'ok', pg_temp.st(public.welcome_valasztas(pg_temp.of('baltadobalas-welcome-2026-11'))));
select pg_temp.mint('b1');
select pg_temp.r('Visszaadas utan ujra valaszthat (masik ajandek mar elfogyott)', 'elfogyott', pg_temp.st(public.welcome_valasztas(pg_temp.of('pixity-welcome-2026-11'))));

-- 6. Lejart, be nem valtott ajandek visszakerul a keretbe
update public.claims set lejarat = now() - interval '1 second' where id = pg_temp.utolso('b2', pg_temp.of('baltadobalas-welcome-2026-11'));
select pg_temp.mint('b12');
select pg_temp.r('Lejart Balta 50% helye masnak', 'ok', pg_temp.st(public.welcome_valasztas(pg_temp.of('baltadobalas-welcome-2026-11'))));

-- 7. Balta 50% csak hetfotol csutortokig, nov. 30. es dec. 3. kozott
select pg_temp.r('Balta 50% pentek nov. 27. (ablak elott)', 'meg_nem_bevalthato',
  (select public.bevaltas_tilto(o, c, '2026-11-27 18:00 Europe/Budapest') from public.offers o join public.claims c on c.offer_id = o.id where c.id = pg_temp.utolso('b3', o.id)));
select pg_temp.r('Balta 50% kedd dec. 1.', 'null',
  (select coalesce(public.bevaltas_tilto(o, c, '2026-12-01 18:00 Europe/Budapest'), 'null') from public.offers o join public.claims c on c.offer_id = o.id where c.id = pg_temp.utolso('b3', o.id)));
select pg_temp.r('Balta 50% pentek dec. 4. (ablak utan)', 'lejart',
  (select public.bevaltas_tilto(o, c, '2026-12-04 18:00 Europe/Budapest') from public.offers o join public.claims c on c.offer_id = o.id where c.id = pg_temp.utolso('b3', o.id)));
select pg_temp.mint('b3');
select pg_temp.r('Balta 50% beváltás most (pentek, ablak elott)', 'meg_nem_bevalthato',
  pg_temp.st(public.igenyles_bevaltas(pg_temp.utolso('b3', pg_temp.of('baltadobalas-welcome-2026-11')))));

-- 8. Pixity dec. 21.: a valaszthatosag vege utan (szimulalva)
update public.offers set igenyelheto_ig = now() - interval '1 second' where nev = 'pixity-welcome-2026-11';
update public.claims set visszaadva = now() where id = pg_temp.utolso('p2', pg_temp.of('pixity-welcome-2026-11'));
select pg_temp.mint('p9');
select pg_temp.r('Pixity dec. 21. (a valaszthatosag vege utan)', 'lejart', pg_temp.st(public.welcome_valasztas(pg_temp.of('pixity-welcome-2026-11'))));

-- 9. Balta 25% (alap): dec. 6-ig 25%, dec. 7-tol 10%; belepes nelkul, korlatlanul
select pg_temp.r('Balta 25% dec. 6.', '25% kedvezmény', (select public.ajanlat_napi_szoveg(o, date '2026-12-06') from public.offers o where o.id = pg_temp.alap('baltadobalas')));
select pg_temp.r('Balta 25% dec. 7. (magatol 10%)', '10% kedvezmény', (select public.ajanlat_napi_szoveg(o, date '2026-12-07') from public.offers o where o.id = pg_temp.alap('baltadobalas')));
select pg_temp.mint(null);
select pg_temp.r('Balta 25% belepes nelkul (1.)', 'ok', pg_temp.st(public.alap_bevaltas_anonim(pg_temp.alap('baltadobalas'))));
select pg_temp.r('Balta 25% belepes nelkul (2., korlatlan)', 'ok', pg_temp.st(public.alap_bevaltas_anonim(pg_temp.alap('baltadobalas'))));
select pg_temp.r('Sima kedvezmeny belepes nelkul (Sugár Bowling)', 'ok', pg_temp.st(public.alap_bevaltas_anonim(pg_temp.alap('sugar-bowling'))));
select pg_temp.r('Kodkepernyo: 5 perc (mp)', '300',
  (select round(extract(epoch from (lejarat - bevaltva)))::text from public.claims where anonim and partner_slug = 'baltadobalas' order by igenyelve desc limit 1));

-- 10. Padel King drop (ejfeltol el, telefonos foglalassal)
select pg_temp.r('Padel foglalasi mod a kinalatban', 'telefon',
  (select a->'foglalas'->>'mod' from json_array_elements(public.kinalat()->'ajanlatok') a where a->>'partner_slug' = 'padel-king-savoya'));
select pg_temp.mint(null);
select pg_temp.r('Padel belepes nelkul', 'nincs_belepve', pg_temp.st(public.drop_igenyles(pg_temp.of('padel-king-drop-2026-11'))));
select pg_temp.mint('d1');
select pg_temp.r('Padel igenyles', 'ok', pg_temp.st(public.drop_igenyles(pg_temp.of('padel-king-drop-2026-11'))));
select pg_temp.r('Padel szabad igenyles utan (20 -> 19)', '19', (select public.ajanlat_szabad(pg_temp.of('padel-king-drop-2026-11'))::text));
select pg_temp.r('Padel masodik aktiv kod', 'van_aktiv', pg_temp.st(public.drop_igenyles(pg_temp.of('padel-king-drop-2026-11'))));
select pg_temp.r('Padel kod: 7 nap (nap)', '7',
  (select round(extract(epoch from (lejarat - igenyelve)) / 86400)::text from public.claims where id = pg_temp.utolso('d1', pg_temp.of('padel-king-drop-2026-11'))));
select pg_temp.r('Padel kedd dec. 1.', 'ma_nem_ervenyes',
  (select public.bevaltas_tilto(o, c, '2026-12-01 18:00 Europe/Budapest') from public.offers o join public.claims c on c.offer_id = o.id where c.id = pg_temp.utolso('d1', o.id)));
select pg_temp.r('Padel szombat nov. 28.', 'null',
  (select coalesce(public.bevaltas_tilto(o, c, '2026-11-28 18:00 Europe/Budapest'), 'null') from public.offers o join public.claims c on c.offer_id = o.id where c.id = pg_temp.utolso('d1', o.id)));
select pg_temp.r('Padel jan. 16. (a kod lejart)', 'lejart',
  (select public.bevaltas_tilto(o, c, '2027-01-16 18:00 Europe/Budapest') from public.offers o join public.claims c on c.offer_id = o.id where c.id = pg_temp.utolso('d1', o.id)));
select pg_temp.r('Padel beváltás most (pentek)', 'ok', pg_temp.st(public.igenyles_bevaltas(pg_temp.utolso('d1', pg_temp.of('padel-king-drop-2026-11')))));
select pg_temp.r('Padel ujra 24 oran belul', 'varakozas', pg_temp.st(public.drop_igenyles(pg_temp.of('padel-king-drop-2026-11'))));
update public.claims set bevaltva = bevaltva - interval '24 hours 1 second' where id = pg_temp.utolso('d1', pg_temp.of('padel-king-drop-2026-11'));
select pg_temp.r('Padel ujra 24 ora utan', 'ok', pg_temp.st(public.drop_igenyles(pg_temp.of('padel-king-drop-2026-11'))));
-- Lejart, fel nem hasznalt kod visszakerul a keretbe
select pg_temp.mint('d2');
select pg_temp.r('Padel masik fiok igenyel', 'ok', pg_temp.st(public.drop_igenyles(pg_temp.of('padel-king-drop-2026-11'))));
select pg_temp.r('Padel szabad (20 - 1 beváltott - 2 aktiv)', '17', (select public.ajanlat_szabad(pg_temp.of('padel-king-drop-2026-11'))::text));
update public.claims set lejarat = now() - interval '1 second' where id = pg_temp.utolso('d2', pg_temp.of('padel-king-drop-2026-11'));
select pg_temp.r('Padel lejart kod visszakerul (17 -> 18)', '18', (select public.ajanlat_szabad(pg_temp.of('padel-king-drop-2026-11'))::text));
select pg_temp.r('Padel lejart utan 24 oran belul', 'varakozas', pg_temp.st(public.drop_igenyles(pg_temp.of('padel-king-drop-2026-11'))));
-- 20 db osszesen: a maradek 18-at mas fiokok viszik, a kovetkezo elfogyott
do $$
declare i int; s text;
begin
  for i in 3..21 loop
    perform pg_temp.mint('d' || i);
    s := pg_temp.st(public.drop_igenyles(pg_temp.of('padel-king-drop-2026-11')));
  end loop;
  perform pg_temp.r('Padel: a keret elfogyott utani igenyles', 'elfogyott', s);
end $$;
-- Igenyles jan. 10. utan (szimulalva)
update public.offers set drop_vege = now() - interval '1 second', drop_kezdes = now() - interval '2 seconds' where nev = 'padel-king-drop-2026-11';
select pg_temp.mint('d30');
select pg_temp.r('Padel igenyles jan. 10. utan', 'lezarult', pg_temp.st(public.drop_igenyles(pg_temp.of('padel-king-drop-2026-11'))));

-- ---------------------------------------------------------------------
-- 11. Meres: egy-egy esemeny minden tipusbol az admin osszesitesben
-- ---------------------------------------------------------------------
select public.kattintas_naplo('baltadobalas', 'foglalas');
select public.kattintas_naplo('pixity', 'masolas');
select pg_temp.mint('b4');
update public.claims set bevaltva = now() where id = pg_temp.utolso('b4', pg_temp.of('baltadobalas-welcome-2026-11'));
select pg_temp.r('Balta 50% ajandek beváltás (szimulalt kedd)', 'ok',
  (select case when bevaltva is not null then 'ok' else 'hiba' end from public.claims where id = pg_temp.utolso('b4', pg_temp.of('baltadobalas-welcome-2026-11'))));
insert into public.adminok (email) values ('admin-teszt@example.invalid') on conflict do nothing;
select pg_temp.mint('admin-teszt');
create temp table m on commit drop as select public.admin_meres((now() at time zone 'Europe/Budapest')::date) as j;
select pg_temp.r('Admin: statusz', 'ok', (select j->>'statusz' from m));
select pg_temp.r('Admin: alap beváltás (belepes nelkul is)', 'true', (select (exists (select 1 from json_array_elements(j->'partnerek') x where x->>'esemeny' = 'bevaltas' and x->>'tipus' = 'alap'))::text from m));
select pg_temp.r('Admin: ajandek igenyles', 'true', (select (exists (select 1 from json_array_elements(j->'partnerek') x where x->>'esemeny' = 'igenyles' and x->>'tipus' = 'ajandek'))::text from m));
select pg_temp.r('Admin: ajandek beváltás', 'true', (select (exists (select 1 from json_array_elements(j->'partnerek') x where x->>'esemeny' = 'bevaltas' and x->>'tipus' = 'ajandek'))::text from m));
select pg_temp.r('Admin: drop igenyles', 'true', (select (exists (select 1 from json_array_elements(j->'partnerek') x where x->>'esemeny' = 'igenyles' and x->>'tipus' = 'drop'))::text from m));
select pg_temp.r('Admin: drop beváltás (PK-001)', 'true', (select (exists (select 1 from json_array_elements(j->'sorok') x where x->>'esemeny' = 'bevaltas' and x->>'tipus' = 'drop' and x->>'kod' like 'PK-%'))::text from m));
select pg_temp.r('Admin: foglalas kattintas', 'true', (select (exists (select 1 from json_array_elements(j->'partnerek') x where x->>'tipus' = 'kattintas' and x->>'esemeny' = 'foglalas'))::text from m));
select pg_temp.r('Admin: CSV sorokban nincs e-mail / nev', 'true', (select (j->'sorok')::text not like '%@%' and (j->'sorok')::text not like '%Teszt%' from m)::text);

-- ---------------------------------------------------------------------
-- 12. Budapesti nap: a "ma igényelték" es az admin napi szamai Europe/Budapest
--     szerint nullazodnak, nem UTC szerint
-- ---------------------------------------------------------------------
create temp table nap_elotte on commit drop as
  select (a->>'ma_igenyelt')::int as db from json_array_elements(public.kinalat()->'ajanlatok') a where a->>'partner_slug' = 'sugar-bowling' and a->>'tipus' = 'alap';
-- Ma 00:30 Budapest (UTC-ben meg az elozo nap 23:30): MAI
insert into public.claims (user_id, offer_id, partner_slug, tipus, szoveg, bevaltva, igenyelve, lejarat, anonim)
values (null, pg_temp.alap('sugar-bowling'), 'sugar-bowling', 'alap', 'teszt',
        ((now() at time zone 'Europe/Budapest')::date + time '00:30') at time zone 'Europe/Budapest',
        ((now() at time zone 'Europe/Budapest')::date + time '00:30') at time zone 'Europe/Budapest',
        now() + interval '5 minutes', true);
-- Tegnap 23:30 Budapest: NEM mai
insert into public.claims (user_id, offer_id, partner_slug, tipus, szoveg, bevaltva, igenyelve, lejarat, anonim)
values (null, pg_temp.alap('sugar-bowling'), 'sugar-bowling', 'alap', 'teszt',
        ((now() at time zone 'Europe/Budapest')::date - 1 + time '23:30') at time zone 'Europe/Budapest',
        ((now() at time zone 'Europe/Budapest')::date - 1 + time '23:30') at time zone 'Europe/Budapest',
        now() + interval '5 minutes', true);
select pg_temp.r('Ma igényelték: Budapest 00:30 mai, tegnap 23:30 nem (+1)', '1',
  ((select (a->>'ma_igenyelt')::int from json_array_elements(public.kinalat()->'ajanlatok') a where a->>'partner_slug' = 'sugar-bowling' and a->>'tipus' = 'alap')
   - (select db from nap_elotte))::text);
select pg_temp.mint('admin-teszt');
create temp table m2 on commit drop as select public.admin_meres((now() at time zone 'Europe/Budapest')::date) as j;
select pg_temp.r('Admin napi: a 00:30-as beváltás a mai budapesti napon', 'true',
  (select (exists (select 1 from json_array_elements(j->'sorok') x where x->>'partner' = 'sugar-bowling'
     and x->>'ido' = to_char((now() at time zone 'Europe/Budapest')::date, 'YYYY-MM-DD') || ' 00:30'))::text from m2));
select pg_temp.r('Admin napi: a tegnap 23:30-as a tegnapi budapesti napon', 'true',
  (select (exists (select 1 from json_array_elements(j->'sorok') x where x->>'partner' = 'sugar-bowling'
     and x->>'ido' = to_char((now() at time zone 'Europe/Budapest')::date - 1, 'YYYY-MM-DD') || ' 23:30'))::text from m2));

-- ---------------------------------------------------------------------
-- 13. A 23:55-os takaritas (a valodi fuggveny): a tesztelo jeloles marad,
--     csak a sorok torlodnek
-- ---------------------------------------------------------------------
insert into en select pg_temp.fiok('en-tesztelo');
update public.profiles set tesztelo = true where id in (select id from en);
insert into public.claims (user_id, offer_id, partner_slug, tipus, szoveg, bevaltva, lejarat)
select en.id, pg_temp.alap('pixity'), 'pixity', 'alap', 'teszt', now(), now() + interval '7 days' from en;
select pg_temp.r('Takaritas elott: a tesztelo fioknak van sora', 'true', (select (count(*) > 0)::text from public.claims c join en on en.id = c.user_id));
select public.indulas_takaritas();
select pg_temp.r('Takaritas utan: a tesztelo sorai torolve', '0', (select count(*)::text from public.claims c join en on en.id = c.user_id));
select pg_temp.r('Takaritas utan: a tesztelo jeloles megmaradt', 'true', (select bool_and(p.tesztelo)::text from public.profiles p join en on en.id = p.id));
select pg_temp.r('Takaritas utan: tesztelo, fiok nelkuli es anonim sor nem maradt', '0',
  (select count(*)::text from public.claims c
   where c.user_id is null or exists (select 1 from public.profiles p where p.id = c.user_id and p.tesztelo)));
select pg_temp.r('Takaritas utan: a nem tesztelo fiokok sorai megmaradnak (a teszt ideiglenes fiokjai)', 'true',
  (select (count(*) > 0)::text from public.claims c join f on f.id = c.user_id));
select pg_temp.r('Takaritas utan: naplo sor', 'takaritas', (select lepes from public.indulas_naplo order by id desc limit 1));

select json_agg(json_build_object('n', n, 'eset', eset, 'vart', vart, 'kapott', kapott, 'rendben', rendben) order by n) as eredmeny,
       count(*) filter (where not rendben) as hibas
from e;

rollback;
