-- ELO ROLLBACKES PROBA (2026-12-11), a supabase/magic_rooms_ajandek.sql eles futtatasa UTAN:
-- a teljes folyamat az elo ajanlaton, VALODI KOD NELKUL. A tranzakcioban a 10
-- valodi kod ideiglenesen foglaltnak latszik, mellettuk 3 PROBA kod; az ajanlat
-- ideiglenesen aktiv. A vegen rollback: a valodi kodok, az ajanlat (kikapcsolva)
-- es minden mas valtozatlan.
begin;
update public.code_pool set assigned_at = now()
where partner_slug = 'magic-rooms' and code like 'SIDEQUEST50-%' and assigned_at is null;
insert into public.code_pool (partner_slug, code, tipus)
select 'magic-rooms', k, 'welcome' from unnest(array['PROBA-MR-1', 'PROBA-MR-2', 'PROBA-MR-3']) k;
update public.offers set aktiv = true where nev = 'magic-rooms-welcome-2026-12';

-- ===================== PROBA =====================
-- Ot ideiglenes felhasznalo (A-E), PROBA kodok (3 db). Valodi kodhoz,
-- valodi felhasznalohoz nem nyul; a vegen rollback.
create temp table t on commit drop as
  select gen_random_uuid() a, gen_random_uuid() b, gen_random_uuid() c, gen_random_uuid() d, gen_random_uuid() e;
create temp table r (n text primary key, v json) on commit drop;
grant select on t to authenticated;
grant insert, select on r to authenticated;
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
select x, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'proba-mr-' || left(x::text, 8) || '@example.com', now(), now()
from t, unnest(array[t.a, t.b, t.c, t.d, t.e]) as x;
insert into public.profiles (id, first_name, age_16_confirmed_at, privacy_accepted_at)
select x, 'Próba', now(), now() from t, unnest(array[t.a, t.b, t.c, t.d, t.e]) as x
on conflict (id) do update set first_name = excluded.first_name;
create temp table mr on commit drop as select id from public.offers where nev = 'magic-rooms-welcome-2026-12';
grant select on mr to authenticated;

-- Nappali ido (8-22) a megadott idopontbol vagy utana
create function pg_temp.nappal(p timestamptz) returns timestamptz language sql as $f$
  select case
    when extract(hour from p at time zone 'Europe/Budapest') between 8 and 21 then p
    when extract(hour from p at time zone 'Europe/Budapest') >= 22
      then (date_trunc('day', p at time zone 'Europe/Budapest') + interval '1 day 9 hours') at time zone 'Europe/Budapest'
    else (date_trunc('day', p at time zone 'Europe/Budapest') + interval '9 hours') at time zone 'Europe/Budapest'
  end
$f$;

insert into r select '0_kinalat', (select json_build_object('szabad', a->'szabad', 'felfedes_nap', a->'felfedes_nap', 'napok', a->'napok',
    'keret_osszesen', a->'keret_osszesen', 'jelveny', a->'jelveny', 'szoveg', a->'szoveg')
  from json_array_elements(public.kinalat()->'ajanlatok') a where a->>'partner_slug' = 'magic-rooms');

-- A: megszerzi (foglalas), visszaadja, ujra megszerzi, felfedi
select set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into r select '1_a_megszerzi', public.welcome_valasztas((select id from mr));
reset role;
insert into r select '1_a_sor', (select json_build_object('kod_null', kod is null, 'foglalva', kod_foglalva, 'bevaltva_null', bevaltva is null,
    'nap', round(extract(epoch from lejarat - igenyelve) / 86400, 2), 'kodbank', (select count(*) from public.code_pool k where k.claim_id = c.id))
  from public.claims c where user_id = (select a from t) and visszaadva is null);
insert into r select '1_szabad_utana', to_json(public.ajanlat_szabad((select id from mr)));
create temp table a_elso on commit drop as select id from public.claims where user_id = (select a from t) and visszaadva is null;
grant select on a_elso to authenticated;
select set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into r select '2_a_visszaadja', public.visszaadas((select id from a_elso));
reset role;
insert into r select '2_szabad_visszaadas_utan', json_build_object('szabad', public.ajanlat_szabad((select id from mr)),
    'kod_vissza', (select count(*) from public.code_pool where partner_slug = 'magic-rooms' and code like 'PROBA-MR-%' and assigned_at is null and claim_id is null));
select set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into r select '3_a_ujra', public.welcome_valasztas((select id from mr));
reset role;
create temp table a_elotte on commit drop as
  select id, lejarat from public.claims where user_id = (select a from t) and visszaadva is null;
grant select on a_elotte to authenticated;
select set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into r select '4_a_felfedi', (select json_build_object('statusz', v->>'statusz', 'proba_kod', v->>'kod' like 'PROBA-MR-%')
  from (select public.kod_felfedese((select id from a_elotte)) as v) x);
insert into r select '4_a_visszaadna_felfedve', public.visszaadas((select id from a_elotte));
insert into r select '4_a_masikat_valasztana', public.welcome_valasztas((select id from mr));
reset role;
insert into r select '4_a_lejarat_marad', to_json((select c.lejarat = a.lejarat from public.claims c join a_elotte a on a.id = c.id));
insert into r select '4_a_bevaltva_null', to_json((select bevaltva is null and felfedve is not null from public.claims where id = (select id from a_elotte)));

-- Emlekezteto (A, teszt cimre szukitve): 5 nappal elotte, aztan 1 nappal elotte, mindketto egyszer
create temp table tok on commit drop as select public.export_token_uj('emlekezteto') as tk;
create temp table ido on commit drop as
  select pg_temp.nappal(lejarat - interval '5 days' + interval '1 hour') as elso,
         pg_temp.nappal(lejarat - interval '1 day' + interval '1 hour') as masodik,
         pg_temp.nappal(lejarat - interval '6 days') as korai
  from a_elotte;
create temp table em on commit drop as
  select 'korai' as n, public.emlekezteto_kovetkezo((select tk from tok), (select email from auth.users where id = (select a from t)), 50, (select korai from ido)) as v
  union all select 'elso', null union all select 'elso_ujra', null union all select 'masodik', null union all select 'masodik_ujra', null;
update em set v = public.emlekezteto_kovetkezo((select tk from tok), (select email from auth.users where id = (select a from t)), 50, (select elso from ido)) where n = 'elso';
update em set v = public.emlekezteto_kovetkezo((select tk from tok), (select email from auth.users where id = (select a from t)), 50, (select elso from ido)) where n = 'elso_ujra';
update em set v = public.emlekezteto_kovetkezo((select tk from tok), (select email from auth.users where id = (select a from t)), 50, (select masodik from ido)) where n = 'masodik';
update em set v = public.emlekezteto_kovetkezo((select tk from tok), (select email from auth.users where id = (select a from t)), 50, (select masodik from ido)) where n = 'masodik_ujra';
insert into r select '5_emlekezteto', (select json_object_agg(n, (select json_agg(json_build_object('napos', x->'napos', 'online', x->'online',
    'felfedett', x->'felfedett', 'visszaadhato', x->'visszaadhato', 'partner', x->'partner', 'ajanlat', x->'ajanlat'))
    from json_array_elements(v->'lista') x)) from em);

-- B: megszerzi, nem fedi fel, lejar: a kod visszamegy (C megkapja)
select set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into r select '6_b_megszerzi', (select json_build_object('statusz', v->>'statusz', 'foglalva', v->'kod_foglalva') from (select public.welcome_valasztas((select id from mr)) v) x);
reset role;
insert into r select '6_szabad_b_utan', to_json(public.ajanlat_szabad((select id from mr)));
update public.claims set igenyelve = now() - interval '15 days', lejarat = now() - interval '1 minute'
where user_id = (select b from t) and visszaadva is null;
insert into r select '6_szabad_b_lejart', to_json(public.ajanlat_szabad((select id from mr)));
select set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into r select '7_c_megszerzi', (select json_build_object('statusz', v->>'statusz') from (select public.welcome_valasztas((select id from mr)) v) x);
reset role;
select set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into r select '7_d_megszerzi', (select json_build_object('statusz', v->>'statusz') from (select public.welcome_valasztas((select id from mr)) v) x);
reset role;
-- C (fel nem fedett) emlekeztetoje: online, visszaadhato
create temp table em_c on commit drop as
  select public.emlekezteto_kovetkezo((select tk from tok), (select email from auth.users where id = (select c from t)), 50,
    pg_temp.nappal((select lejarat from public.claims where user_id = (select c from t) and visszaadva is null) - interval '5 days' + interval '1 hour')) as v;
insert into r select '7_c_emlekezteto', (select json_agg(json_build_object('napos', x->'napos', 'online', x->'online',
    'felfedett', x->'felfedett', 'visszaadhato', x->'visszaadhato')) from em_c, json_array_elements(v->'lista') x);
insert into r select '7_kodbank', json_build_object(
  'b_kodja_vissza', (select count(*) from public.code_pool k join public.claims c on c.id = k.claim_id where c.user_id = (select b from t)),
  'foglalt', (select count(*) from public.code_pool where partner_slug = 'magic-rooms' and code like 'PROBA-MR-%' and assigned_at is not null),
  'szabad', public.ajanlat_szabad((select id from mr)));
-- E: elfogyott; B ujra: elfogyott (a lejart helye mar Ce)
select set_config('request.jwt.claims', json_build_object('sub', e, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into r select '8_e_elfogyott', public.welcome_valasztas((select id from mr));
reset role;
select set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into r select '8_b_ujra', public.welcome_valasztas((select id from mr));
reset role;
insert into r select '8_kinalat_elfogyott', (select a->'szabad' from json_array_elements(public.kinalat()->'ajanlatok') a where a->>'partner_slug' = 'magic-rooms');

-- Tobbi: a Pixity ajandek valtozatlanul elfogyott
create temp table px on commit drop as select id from public.offers where nev = 'pixity-welcome-2026-11';
grant select on px to authenticated;
select set_config('request.jwt.claims', json_build_object('sub', e, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into r select '9_e_pixity', public.welcome_valasztas((select id from px));
reset role;
insert into r select '9_valodi_kodok', json_build_object('db', (select count(*) from public.code_pool where code like 'SIDEQUEST50-%'),
  'kiadva_igenylesnek', (select count(*) from public.code_pool where code like 'SIDEQUEST50-%' and (claim_id is not null or assigned_to is not null)));

select json_object_agg(n, v order by n) as proba from r;
rollback;
