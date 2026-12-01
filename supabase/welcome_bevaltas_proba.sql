-- ROLLBACKES PROBA (2026-12-01): udvozlo ajandek beváltasa a pultnal, eles
-- adatbazison. Egy ideiglenes, NEM tesztelo profilnak sajat Balta 50%
-- igenylese, a beváltast az o nevében (authenticated szerep, mint a bongeszo)
-- inditjuk. A 10 valodi igenyleshez nem nyul; a vegen rollback.
begin;

create temp table t on commit drop as
  select gen_random_uuid() as uid, gen_random_uuid() as cid;
create temp table eredmeny (n integer, v json) on commit drop;
grant select on t to authenticated;
grant insert on eredmeny to authenticated;

-- Ideiglenes felhasznalo + profil + igenyles (offer 25: Baltadobálás 50%, welcome)
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
select uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'proba-' || left(uid::text, 8) || '@example.com', now(), now()
from t;
insert into public.profiles (id, first_name, age_16_confirmed_at, privacy_accepted_at)
select uid, 'Próba', now(), now() from t
on conflict (id) do update set first_name = excluded.first_name;
insert into public.claims (id, user_id, offer_id, partner_slug, tipus, szoveg, lejarat)
select cid, uid, 25, 'baltadobalas', 'welcome', '50% kedvezmény', timestamptz '2026-12-03 23:59:59 Europe/Budapest'
from t;

-- A felhasznalo neveben, ahogy a bongeszo hivja (Beváltom a pultnál)
select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into eredmeny select 1, public.igenyles_bevaltas((select cid from t));
-- Ujranyitas 5 percen belul (ugyanaz a kepernyo)
insert into eredmeny select 2, public.igenyles_bevaltas((select cid from t));
reset role;

-- Sheet: ugyanaz a logika, mint az eles exportban (ideiglenes token a tranzakcion belul)
create temp table tok on commit drop as select public.export_token_uj('proba-sheet') as sheet;
create temp table export on commit drop as select public.sheet_export((select sheet from tok)) as v;

select json_build_object(
  'elso_hivas', (select v from eredmeny where n = 1),
  'ujranyitas', (select v->>'statusz' from eredmeny where n = 2),
  'ujranyitas_ugyanaz_az_ido', (select (a.v->>'bevaltva') = (b.v->>'bevaltva') from eredmeny a, eredmeny b where a.n = 1 and b.n = 2),
  'kepernyo_perc', (select extract(epoch from ((v->>'lejarat')::timestamptz - (v->>'bevaltva')::timestamptz)) / 60 from eredmeny where n = 1),
  'claim_bevaltva', (select to_char(bevaltva at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI:SS') from public.claims where id = (select cid from t)),
  'sheet_sor', (select r from export, json_array_elements(v->'bevaltasok') r, public.claims c
                where c.id = (select cid from t) and r->>5 = c.rovid_kod),
  'tiz_valodi_erintetlen', (select count(*) from public.claims where offer_id = 25
     and rovid_kod in ('DY5M','EQDV','N9F8','K43J','ECKR','K4KN','XG78','R7GQ','UMEX','RTVZ')
     and bevaltva is null and visszaadva is null)
) as proba;
rollback;
