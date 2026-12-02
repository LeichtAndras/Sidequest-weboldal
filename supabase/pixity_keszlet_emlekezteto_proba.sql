-- ROLLBACKES PROBA: supabase/pixity_keszlet_emlekezteto.sql. Ideiglenes
-- proba felhasznalo es ket ideiglenes (PROBA, nem aktiv) ajanlat a keszlet
-- viselkedesehez; a vegen rollback. E-mail cimet nem ir ki.
begin;

create temp table t on commit drop as select gen_random_uuid() as uid;
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
select uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'proba-' || left(uid::text, 8) || '@example.com', now(), now() from t;
insert into public.profiles (id, first_name, age_16_confirmed_at, privacy_accepted_at)
select uid, 'Próba', now(), now() from t
on conflict (id) do update set first_name = excluded.first_name;

-- Online kodos (kozos kod) es helyszini proba ajanlat, nem aktiv
create temp table aj on commit drop as
with o1 as (
  insert into public.offers (nev, tipus, partner_slug, szoveg, jelveny, mod, keret, ervenyes_nap, aktiv, keret_osszesen, kozos_kod)
  values ('PROBA-online-1201', 'welcome', 'pixity', '40% PROBA', '40%', 'online_kod', 2, 7, false, true, 'PROBA40') returning id
), o2 as (
  insert into public.offers (nev, tipus, partner_slug, szoveg, jelveny, mod, keret, ervenyes_nap, aktiv, keret_osszesen)
  values ('PROBA-hely-1201', 'welcome', 'baltadobalas', '50% PROBA', '50%', 'helyszini', 1, 7, false, true) returning id
)
select (select id from o1) as onl, (select id from o2) as hely;

-- Lejart igenylesek: online felfedett, online fel nem fedett, helyszini
insert into public.claims (user_id, offer_id, partner_slug, tipus, szoveg, igenyelve, lejarat, kod, felfedve)
select t.uid, aj.onl, 'pixity', 'welcome', '40% PROBA', now() - interval '8 days', now() - interval '1 hour', 'PROBA40', now() - interval '8 days' from t, aj
union all
select t.uid, aj.onl, 'pixity', 'welcome', '40% PROBA', now() - interval '8 days', now() - interval '1 hour', 'PROBA40', null from t, aj
union all
select t.uid, aj.hely, 'baltadobalas', 'welcome', '50% PROBA', now() - interval '8 days', now() - interval '1 hour', null, null from t, aj;

create temp table regi on commit drop as
select public.ajanlat_szabad(aj.onl) as onl, public.ajanlat_szabad(aj.hely) as hely,
       (select public.ajanlat_szabad(id) from public.offers where nev = 'pixity-welcome-2026-11') as pixity
from aj;

-- ===== A modositas =====
-- =====================================================================
-- Online kodos keszlet es Pixity emlekezteto, 2026-12-01. MEG NEM FUTOTT:
-- elotte rollbackes proba (supabase/pixity_keszlet_emlekezteto_proba.sql),
-- eles csak OK utan, 22:00 UTAN (a 4 Pixity igenyles mar a 4 napos ablakban
-- van: elotte az orankenti futas azonnal kuldene; 22:00 utan az ejszakai
-- szabaly miatt a dec. 2. reggeli, 8:25-os futas kuldi, egyszer).
--
--   1. ajanlat_felhasznalt: online kodos ajanlatnal (offers.mod = 'online_kod')
--      a FELFEDETT kodu igenyles lejarat utan is felhasznalt marad, a helye nem
--      ker vissza a keszletbe (a kozos kodot, pl. SIDEQUEST40, a partner csak
--      adott szamszor fogadja el). A fel nem fedett es a visszaadott ugyanugy
--      visszamegy, mint eddig. Helyszini ajanlatnal (Baltadobálás, Padel 27)
--      a felfedve mindig ures: nincs valtozas.
--   2. offers.emlekezteto_nap: ajanlatonkent hany nappal a lejarat elott menjen
--      az emlekezteto (ures: a regi 2 / 1 napos szabaly). Pixity (24): 4.
--   3. offers.emlekezteto_felfedett_is: a mar felfedett online kodra is menjen
--      emlekezteto (alap: nem). Pixity (24): igen.
--   4. emlekezteto_kovetkezo: a ket beallitas; minden mas szabaly valtozatlan
--      (ejjel nem, legalabb 12 ora hatra, igenylesenkent egyszer, kezi kampany
--      utan nem). Uj mezo a listaban: felfedett.
-- Tobbszor is lefuttathato.
-- =====================================================================

-- 1. Felhasznalt helyek: a felfedett online kod lejarat utan sem ker vissza
create or replace function public.ajanlat_felhasznalt(p_ajanlat bigint)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(c.id)::integer
  from public.offers o
  join public.claims c on c.offer_id = o.id
  where o.id = p_ajanlat
    and c.visszaadva is null
    and case o.tipus
      when 'drop' then o.varakozas_ora is null or c.bevaltva is not null or c.lejarat > now()
                       or (o.mod = 'online_kod' and c.felfedve is not null)
      when 'alap' then c.honap = public.ez_a_honap()
      else (o.keret_osszesen or c.honap = public.ez_a_honap())
           and (c.bevaltva is not null or c.lejarat > now() or (o.mod = 'online_kod' and c.felfedve is not null))
    end
$$;

-- 2-3. Ajanlatonkenti emlekezteto beallitasok
alter table public.offers add column if not exists emlekezteto_nap integer
  check (emlekezteto_nap is null or emlekezteto_nap between 1 and 30);
alter table public.offers add column if not exists emlekezteto_felfedett_is boolean not null default false;
update public.offers
set emlekezteto_nap = 4, emlekezteto_felfedett_is = true
where nev = 'pixity-welcome-2026-11';

-- 4. Az automatikus emlekezteto (a fenti ket beallitassal)
create or replace function public.emlekezteto_kovetkezo(
  p_token text,
  p_teszt_email text default null,
  p_max integer default 50,
  p_most timestamptz default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_most timestamptz := coalesce(p_most, now());
  v_ora integer := extract(hour from v_most at time zone 'Europe/Budapest')::int;
  v_lista json;
begin
  if not public.emlekezteto_token_ervenyes(p_token) then
    return json_build_object('hiba', 'nincs_jogosultsag');
  end if;
  -- Ejjel (22:00-8:00) nem megy semmi; reggel 8-kor a kozben esedekesse valtak is
  if v_ora < 8 or v_ora >= 22 then
    return json_build_object('ejjel', true, 'lista', '[]'::json);
  end if;

  with esedekes as (
    select c.id, u.email, p.first_name, pr.name as partner, c.szoveg, c.lejarat, c.tipus, c.kod, c.bevaltva, c.felfedve,
           c.igenyelve, o.emlekezteto_nap,
           case
             -- 2026-12-01: ajanlatonkenti elore jelzes (pl. Pixity: 4 nap), ha az igenyles ennyivel elotte volt
             when o.emlekezteto_nap is not null and c.lejarat - c.igenyelve >= make_interval(days => o.emlekezteto_nap)
               then c.lejarat - make_interval(days => o.emlekezteto_nap)
             when c.lejarat - c.igenyelve >= interval '48 hours' then c.lejarat - interval '48 hours'
             when c.lejarat - c.igenyelve >= interval '24 hours' then c.lejarat - interval '24 hours'
           end as cel
    from public.claims c
    join public.profiles p on p.id = c.user_id
    join auth.users u on u.id = c.user_id
    join public.partners pr on pr.slug = c.partner_slug
    left join public.offers o on o.id = c.offer_id
    where c.tipus in ('welcome', 'drop')
      and c.visszaadva is null
      and c.lejarat > v_most
      and u.email is not null
      -- pultnal: meg be nem valtott; online kod: meg nem felfedett, vagy az ajanlatnal
      -- a felfedettre is kerunk emlekeztetot (2026-12-01: Pixity kozos kod)
      and ((c.kod is null and c.bevaltva is null)
           or (c.kod is not null and (c.felfedve is null or coalesce(o.emlekezteto_felfedett_is, false))))
      and not exists (select 1 from public.emlekeztetok e where e.igenyles_id = c.id)
      -- 2026-12-01: kezi kampany utan automatikus nem megy
      and not exists (select 1 from public.egyszeri_kuldesek x where x.igenyles_id = c.id)
      and case
            when p_teszt_email is null
              then not p.tesztelo and coalesce(o.nev, '') not ilike 'PROBA%' and c.partner_slug not ilike 'proba%'
            else lower(u.email) = lower(btrim(p_teszt_email))
          end
  ),
  kivalasztott as (
    select * from esedekes
    where cel is not null and v_most >= cel
      -- Kesoi potlas (pl. a szkript nem futott) csak, ha meg legalabb 12 ora van hatra
      and lejarat - v_most >= interval '12 hours'
    order by lejarat
    limit greatest(0, least(coalesce(p_max, 50), 90))
  ),
  jelolt as (
    insert into public.emlekeztetok (igenyles_id, kuldve, teszt)
    select id, v_most, p_teszt_email is not null from kivalasztott
    on conflict (igenyles_id) do nothing
    returning igenyles_id
  )
  select coalesce(json_agg(json_build_object(
           'igenyles', k.id,
           'email', k.email,
           'keresztnev', k.first_name,
           'partner', k.partner,
           'ajanlat', k.szoveg,
           'tipus', k.tipus,
           'online', k.kod is not null,
           'lejarat', public.emlekezteto_ido(k.lejarat),
           'lejarat_iso', k.lejarat,
           -- Melyik szabaly szerint megy: 2 (ket nappal elotte) vagy 1 (egy nappal elotte)
           'napos', case
                      when k.emlekezteto_nap is not null and k.lejarat - k.igenyelve >= make_interval(days => k.emlekezteto_nap) then k.emlekezteto_nap
                      when k.lejarat - k.igenyelve >= interval '48 hours' then 2 else 1 end,
           -- Online kod, amit mar megnezett (a level mas: "Ha már foglaltál, ...")
           'felfedett', k.kod is not null and k.felfedve is not null,
           -- Pultos kod be nem valtva, online kod meg nem felfedve: visszaadhato
           'visszaadhato', (k.kod is null and k.bevaltva is null) or (k.kod is not null and k.felfedve is null),
           'link', 'https://sidequestbp.hu/fiokom/#kod-' || k.id
         ) order by k.lejarat), '[]'::json)
  into v_lista
  from kivalasztott k
  join jelolt j on j.igenyles_id = k.id;

  return json_build_object('ejjel', false, 'lista', v_lista);
end;
$$;
revoke execute on function public.emlekezteto_kovetkezo(text, text, integer, timestamptz) from public;
grant execute on function public.emlekezteto_kovetkezo(text, text, integer, timestamptz) to anon;

-- 5. Ellenorzes (csak olvas)
select json_build_object(
  'pixity_beallitas', (select json_build_object('emlekezteto_nap', emlekezteto_nap, 'felfedett_is', emlekezteto_felfedett_is)
                       from public.offers where nev = 'pixity-welcome-2026-11'),
  'mas_ajanlat_beallitassal', (select count(*) from public.offers where (emlekezteto_nap is not null or emlekezteto_felfedett_is) and nev <> 'pixity-welcome-2026-11'),
  'pixity_szabad', (select public.ajanlat_szabad(id) from public.offers where nev = 'pixity-welcome-2026-11'),
  'token_nelkul', public.emlekezteto_kovetkezo('rossz-token')
) as pixity_keszlet_emlekezteto;

-- ===== Ellenorzes =====
create temp table uj on commit drop as
select public.ajanlat_szabad(aj.onl) as onl, public.ajanlat_szabad(aj.hely) as hely,
       (select public.ajanlat_szabad(id) from public.offers where nev = 'pixity-welcome-2026-11') as pixity
from aj;

create temp table tok on commit drop as select public.export_token_uj('emlekezteto') as t;
-- Ma 22:30 (ejjel): semmi; holnap 8:25: a Pixity; ujra 8:25: semmi (egyszer)
create temp table ejjel on commit drop as
  select public.emlekezteto_kovetkezo((select t from tok), null, 50, timestamptz '2026-12-01 22:30:00 Europe/Budapest') as v;
create temp table reggel on commit drop as
  select public.emlekezteto_kovetkezo((select t from tok), null, 50, timestamptz '2026-12-02 08:25:00 Europe/Budapest') as v;
create temp table ujra on commit drop as
  select public.emlekezteto_kovetkezo((select t from tok), null, 50, timestamptz '2026-12-02 08:25:00 Europe/Budapest') as v;

select json_build_object(
  'keszlet_lejarat_utan', json_build_object(
    'online_felfedett_es_felfedetlen_keret2', json_build_object('elotte', (select onl from regi), 'utana', (select onl from uj)),
    'helyszini_keret1', json_build_object('elotte', (select hely from regi), 'utana', (select hely from uj)),
    'pixity_24_most', json_build_object('elotte', (select pixity from regi), 'utana', (select pixity from uj))),
  'ma_2230', json_build_object('ejjel', (select v->>'ejjel' from ejjel), 'db', (select json_array_length(v->'lista') from ejjel)),
  'holnap_0825_db', (select json_array_length(v->'lista') from reggel),
  'holnap_0825', (select json_agg(json_build_object('keresztnev', x->>'keresztnev', 'partner', x->>'partner', 'ajanlat', x->>'ajanlat',
                    'lejarat', x->>'lejarat', 'napos', x->>'napos', 'felfedett', x->>'felfedett', 'visszaadhato', x->>'visszaadhato', 'online', x->>'online'))
                  from reggel, json_array_elements(v->'lista') x),
  'ujra_0825_db', (select json_array_length(v->'lista') from ujra)
) as proba;
rollback;
