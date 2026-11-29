-- PROBA (emlekezteto.sql): a vegen rollback, semmi nem marad. Ideiglenes
-- felhasznalok es igenylesek; az idot a p_most parameter szimulalja (R = holnap 12:00).
begin;
-- 1. Kik kaptak emlekeztetot
create table if not exists public.emlekeztetok (
  igenyles_id uuid primary key references public.claims (id) on delete cascade,
  kuldve timestamptz not null default now(),
  teszt boolean not null default false
);
alter table public.emlekeztetok enable row level security;
revoke all on public.emlekeztetok from public, anon, authenticated;

-- 2. Token (csak az "emlekezteto" nevu)
create or replace function public.emlekezteto_token_ervenyes(p_token text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_token is not null and exists (
    select 1 from public.export_tokenek
    where nev = 'emlekezteto' and token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
  )
$$;
revoke execute on function public.emlekezteto_token_ervenyes(text) from public, anon, authenticated;

-- "december 3., szerda 23:59" (budapesti ido)
create or replace function public.emlekezteto_ido(p timestamptz)
returns text
language sql
immutable
set search_path = public
as $$
  select (array['január','február','március','április','május','június','július',
                'augusztus','szeptember','október','november','december'])[extract(month from p at time zone 'Europe/Budapest')::int]
         || ' ' || extract(day from p at time zone 'Europe/Budapest')::int || '., '
         || (array['hétfő','kedd','szerda','csütörtök','péntek','szombat','vasárnap'])[extract(isodow from p at time zone 'Europe/Budapest')::int]
         || ' ' || to_char(p at time zone 'Europe/Budapest', 'HH24:MI')
$$;

-- 3. Az esedekes emlekeztetok (egyben jelolve)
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
           c.igenyelve,
           case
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
      -- pultnal: meg be nem valtott; online kod: meg nem felfedett
      and ((c.kod is null and c.bevaltva is null) or (c.kod is not null and c.felfedve is null))
      and not exists (select 1 from public.emlekeztetok e where e.igenyles_id = c.id)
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
           'napos', case when k.lejarat - k.igenyelve >= interval '48 hours' then 2 else 1 end,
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

-- 4. Sikertelen kuldes: a jeloles vissza (a kovetkezo futas ujra probalja)
create or replace function public.emlekezteto_sikertelen(p_token text, p_igenyles uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.emlekezteto_token_ervenyes(p_token) then
    return json_build_object('hiba', 'nincs_jogosultsag');
  end if;
  delete from public.emlekeztetok where igenyles_id = p_igenyles;
  return json_build_object('statusz', 'ok');
end;
$$;
revoke execute on function public.emlekezteto_sikertelen(text, uuid) from public;
grant execute on function public.emlekezteto_sikertelen(text, uuid) to anon;

create temp table e (n serial, eset text, vart text, kapott text) on commit drop;
create temp table tok on commit drop as
  select public.export_token_uj('emlekezteto') as t, public.export_token_uj('proba-sheet') as sheet;
select set_config('sq.r', (((now() at time zone 'Europe/Budapest')::date + 1 + time '12:00') at time zone 'Europe/Budapest')::text, true);

-- Ideiglenes felhasznalok: A, B (sima), T (tesztelo)
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at) values
  ('7e57e57e-0000-4000-8000-0000000000c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'emlek-a@example.invalid', now(), now()),
  ('7e57e57e-0000-4000-8000-0000000000c2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'emlek-b@example.invalid', now(), now()),
  ('7e57e57e-0000-4000-8000-0000000000c3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'emlek-t@example.invalid', now(), now());
insert into public.profiles (id, first_name, age_16_confirmed_at, privacy_accepted_at, tesztelo) values
  ('7e57e57e-0000-4000-8000-0000000000c1', 'Anna', now(), now(), false),
  ('7e57e57e-0000-4000-8000-0000000000c2', 'Bence', now(), now(), false),
  ('7e57e57e-0000-4000-8000-0000000000c3', 'Teszt', now(), now(), true);

-- Igenylesek (R-hez kepest)
create temp table ig (nev text primary key, id uuid) on commit drop;
with r as (select current_setting('sq.r')::timestamptz as r),
uj as (
  insert into public.claims (user_id, offer_id, partner_slug, tipus, szoveg, igenyelve, lejarat, kod, bevaltva, felfedve, visszaadva)
  select x.u::uuid, x.o, x.p, x.t, x.sz, r.r + x.ig, r.r + x.lej, x.kod, case when x.bev then r.r - interval '1 hour' end, case when x.ff then r.r - interval '1 hour' end, case when x.vissza then r.r - interval '1 hour' end
  from r, (values
    ('a1', '7e57e57e-0000-4000-8000-0000000000c1', (select id from public.offers where partner_slug = 'baltadobalas' and tipus = 'welcome' and aktiv limit 1), 'baltadobalas', 'welcome', '50% kedvezmény', interval '-3 days', interval '47 hours', null, false, false, false),
    ('a2', '7e57e57e-0000-4000-8000-0000000000c1', (select id from public.offers where nev = 'padel-king-drop-2026-11'), 'padel-king-savoya', 'drop', '25% a pályafoglalásból', interval '-13 hours', interval '23 hours', null, false, false, false),
    ('a3', '7e57e57e-0000-4000-8000-0000000000c1', (select id from public.offers where nev = 'padel-king-drop-2026-12-playtomic'), 'padel-king-savoya', 'drop', 'proba 20 ora', interval '-2 hours', interval '18 hours', null, false, false, false),
    ('b1', '7e57e57e-0000-4000-8000-0000000000c2', (select id from public.offers where partner_slug = 'pixity' and tipus = 'welcome' and aktiv limit 1), 'pixity', 'welcome', '40% (felfedve)', interval '-3 days', interval '47 hours', 'PROBA-KOD', false, true, false),
    ('b2', '7e57e57e-0000-4000-8000-0000000000c2', (select id from public.offers where nev = 'padel-king-drop-2026-11'), 'padel-king-savoya', 'drop', 'beváltva', interval '-3 days', interval '47 hours', null, true, false, false),
    ('b3', '7e57e57e-0000-4000-8000-0000000000c2', (select id from public.offers where nev = 'padel-king-drop-2026-12-playtomic'), 'padel-king-savoya', 'drop', 'visszaadva', interval '-3 days', interval '47 hours', null, false, false, true),
    ('b4', '7e57e57e-0000-4000-8000-0000000000c2', (select id from public.offers where partner_slug = 'baltadobalas' and tipus = 'welcome' and aktiv limit 1), 'baltadobalas', 'welcome', 'lejárt', interval '-8 days', interval '-1 hour', null, false, false, false),
    ('t1', '7e57e57e-0000-4000-8000-0000000000c3', (select id from public.offers where partner_slug = 'baltadobalas' and tipus = 'welcome' and aktiv limit 1), 'baltadobalas', 'welcome', 'tesztelő', interval '-3 days', interval '47 hours', null, false, false, false)
  ) as x(nev, u, o, p, t, sz, ig, lej, kod, bev, ff, vissza)
  returning id, user_id, szoveg
)
insert into ig select case
  when szoveg = '50% kedvezmény' then 'a1' when szoveg = '25% a pályafoglalásból' then 'a2' when szoveg = 'proba 20 ora' then 'a3'
  when szoveg = '40% (felfedve)' then 'b1' when szoveg = 'beváltva' then 'b2' when szoveg = 'visszaadva' then 'b3'
  when szoveg = 'lejárt' then 'b4' else 't1' end, id from uj;

create temp table h (k text primary key, j json) on commit drop;
-- Csak az ideiglenes cimek elemei
create or replace function pg_temp.sajat(j json) returns text language sql as $f$
  select coalesce(string_agg(x->>'ajanlat', ' + ' order by x->>'ajanlat'), '-') from json_array_elements(j->'lista') x where x->>'email' like 'emlek-%'
$f$;

insert into h select 'rossz', public.emlekezteto_kovetkezo('rossz');
insert into e (eset, vart, kapott) select 'Rossz token', 'nincs_jogosultsag', (select j->>'hiba' from h where k = 'rossz');
insert into h select 'sheet', public.emlekezteto_kovetkezo((select sheet from tok));
insert into e (eset, vart, kapott) select 'A Sheet tokene itt nem jo', 'nincs_jogosultsag', (select j->>'hiba' from h where k = 'sheet');
insert into h select 'ejjel', public.emlekezteto_kovetkezo((select t from tok), null, 50, current_setting('sq.r')::timestamptz + interval '11 hours');
insert into e (eset, vart, kapott) select 'Ejjel 23:00: semmi', 'true -', (select (j->>'ejjel') || ' ' || pg_temp.sajat(j) from h where k = 'ejjel');
insert into h select 'korai', public.emlekezteto_kovetkezo((select t from tok), null, 50, current_setting('sq.r')::timestamptz - interval '2 hours');
insert into e (eset, vart, kapott) select '10:00 (meg egyik sem esedekes)', '-', (select pg_temp.sajat(j) from h where k = 'korai');
insert into h select 'r', public.emlekezteto_kovetkezo((select t from tok), null, 50, current_setting('sq.r')::timestamptz);
insert into e (eset, vart, kapott) select '12:00 eles mod: a 2 napos es az 1 napos', '25% a pályafoglalásból + 50% kedvezmény', (select pg_temp.sajat(j) from h where k = 'r');
insert into e (eset, vart, kapott) select 'Tesztelo eles modban nem kap', '0',
  (select count(*) from h, json_array_elements(j->'lista') x where k = 'r' and x->>'email' = 'emlek-t@example.invalid')::text;
insert into e (eset, vart, kapott) select 'Elem tartalma (a1)', 'Anna | Baltadobálás | true | true',
  (select (x->>'keresztnev') || ' | ' || (x->>'partner') || ' | ' || (x->>'visszaadhato') || ' | ' || ((x->>'link') = 'https://sidequestbp.hu/fiokom/#kod-' || (select id from ig where nev = 'a1'))::text
   from h, json_array_elements(j->'lista') x where k = 'r' and x->>'ajanlat' = '50% kedvezmény');
insert into e (eset, vart, kapott) select 'Lejarat szovegesen (a1)', 'nap., hétnap ÓÓ:PP',
  (select case when x->>'lejarat' ~ '^[a-záéíóöőúüű]+ [0-9]+\., [a-záéíóöőúüű]+ [0-9]{2}:[0-9]{2}$' then 'nap., hétnap ÓÓ:PP' else x->>'lejarat' end
   from h, json_array_elements(j->'lista') x where k = 'r' and x->>'ajanlat' = '50% kedvezmény');
insert into h select 'r2', public.emlekezteto_kovetkezo((select t from tok), null, 50, current_setting('sq.r')::timestamptz + interval '1 hour');
insert into e (eset, vart, kapott) select '13:00: egyszer mar ment, tobbet nem', '-', (select pg_temp.sajat(j) from h where k = 'r2');
insert into h select 'hiba', public.emlekezteto_sikertelen((select t from tok), (select id from ig where nev = 'a1'));
insert into h select 'r3', public.emlekezteto_kovetkezo((select t from tok), null, 50, current_setting('sq.r')::timestamptz + interval '1 hour');
insert into e (eset, vart, kapott) select 'Sikertelen kuldes utan ujra jon', '50% kedvezmény', (select pg_temp.sajat(j) from h where k = 'r3');
insert into h select 'teszt', public.emlekezteto_kovetkezo((select t from tok), 'emlek-t@example.invalid', 50, current_setting('sq.r')::timestamptz + interval '2 hours');
insert into e (eset, vart, kapott) select 'Teszt mod: csak a megadott cim (tesztelo is)', 'tesztelő',
  (select coalesce(string_agg(x->>'ajanlat', ' + '), '-') from h, json_array_elements(j->'lista') x where k = 'teszt');
insert into e (eset, vart, kapott) select 'Teszt jeloles: teszt = true', 'true',
  (select teszt::text from public.emlekeztetok where igenyles_id = (select id from ig where nev = 't1'));
insert into e (eset, vart, kapott) select 'Soha: 20 oras, felfedett, beváltott, visszaadott, lejart', '0',
  (select count(*) from public.emlekeztetok where igenyles_id in (select id from ig where nev in ('a3', 'b1', 'b2', 'b3', 'b4')))::text;

select json_agg(json_build_object('n', n, 'eset', eset, 'vart', vart, 'kapott', kapott, 'rendben', kapott = vart) order by n) as eredmeny,
       count(*) filter (where kapott is distinct from vart) as hibas
from e;

rollback;
