-- =====================================================================
-- FIGYELEM (2026-12-02): az egyszeri_kuldes_lista uj (5 parameteres) valtozata a
-- supabase/pixity_lejarat.sql-ben van; ezt a fajlt ne futtasd ujra utana.
-- Egyszeri (kezi) e-mail kampanyok naploja, 2026-12-01. ELES 2026-12-01 19:12 (korabban: MEG NEM FUTOTT):
-- elotte rollbackes proba (supabase/egyszeri_kuldes_proba.sql), eles csak OK utan.
-- Utana a supabase/sheet_export.sql (Beváltások: Emlékeztető kiküldve,
-- Web – Emlékeztetők: a kezi kuldesek is).
--
-- Miert: 2026-11-30 15:55-kor egy kezi szkript (baltaEmlekeztetoMost) 7
-- Baltadobálás ajandek-tulajdonosnak kuldott emlekeztetot, de az
-- emlekezteto_kovetkezo() fuggvenyt szimulalt idovel (2026-12-02 08:00) hivta,
-- ezert az emlekeztetok tablaba "2026-12-02 08:00" kerult kuldesi idonek, es
-- automatikus emlekeztetonek latszik. A kesobb igenyelt 3 kodnak (N9F8, EQDV,
-- DY5M) ezert nincs ideje: oket meg senki nem ertesitette.
--
--   1. egyszeri_kuldesek: kezi kampanyok naploja (igenyles, kampany, ido).
--      Igenylesenkent es kampanyonkent egy sor, igy egy kampany ketszer nem
--      megy ki ugyanannak.
--   2. A 7 nov. 30-i kuldes atkerul ide a valodi idovel (2026-11-30 15:55,
--      kampany: balta-1130), es kikerul az automatikus emlekeztetok kozul.
--   3. emlekezteto_kovetkezo(): ha egy igenylesre mar ment kezi kampany,
--      automatikus emlekezteto nem megy (senki ne kapjon ket levelet egy napon).
--      Minden mas szabaly valtozatlan.
--   4. egyszeri_kuldes_lista(token, kampany, partner, kodok): a megadott rovid
--      kodokbol a meg ervenyesek (nem visszaadott, nem beváltott, nem lejart,
--      e-mail cimmel, nem tesztelo), egyben naplozva. Csak az ujonnan naplozottakat
--      adja vissza, igy egy ujrafuttatas nem kuld ketszer.
--   5. egyszeri_kuldes_sikertelen(token, kampany, igenyles): naplo vissza.
--   A token az emlekeztetoe (export_tokenek, nev = 'emlekezteto').
-- Tobbszor is lefuttathato.
-- =====================================================================

-- 1. Naplo
create table if not exists public.egyszeri_kuldesek (
  igenyles_id uuid not null references public.claims (id) on delete cascade,
  kampany text not null check (kampany ~ '^[a-z0-9-]{1,40}$'),
  kuldve timestamptz not null default now(),
  primary key (igenyles_id, kampany)
);
alter table public.egyszeri_kuldesek enable row level security;
revoke all on public.egyszeri_kuldesek from public, anon, authenticated;

-- 2. A nov. 30-i kezi Balta-kuldes: valodi idovel at ide, ki az automatikusak kozul.
--    Csak azok a sorok, amelyek a szimulalt 2026-12-02 08:00-as idot viselik.
with athelyezett as (
  delete from public.emlekeztetok em
  using public.claims c
  where c.id = em.igenyles_id
    and c.partner_slug = 'baltadobalas'
    and em.kuldve = timestamptz '2026-12-02 08:00:00 Europe/Budapest'
    and not em.teszt
  returning em.igenyles_id
)
insert into public.egyszeri_kuldesek (igenyles_id, kampany, kuldve)
select igenyles_id, 'balta-1130', timestamptz '2026-11-30 15:55:00 Europe/Budapest' from athelyezett
on conflict (igenyles_id, kampany) do nothing;

-- 3. Az automatikus emlekezteto: kezi kampany utan nem megy (a tobbi valtozatlan)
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

-- 4. Kezi kampany cimzettjei (egyben naplozva)
create or replace function public.egyszeri_kuldes_lista(
  p_token text,
  p_kampany text,
  p_partner text,
  p_kodok text[]
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lista json;
begin
  if not public.emlekezteto_token_ervenyes(p_token) then
    return json_build_object('hiba', 'nincs_jogosultsag');
  end if;
  if p_kampany !~ '^[a-z0-9-]{1,40}$' or coalesce(cardinality(p_kodok), 0) not between 1 and 100 then
    return json_build_object('hiba', 'hibas_adat');
  end if;

  with ervenyes as (
    select c.id, u.email, p.first_name
    from public.claims c
    join public.profiles p on p.id = c.user_id
    join auth.users u on u.id = c.user_id
    where c.partner_slug = p_partner
      and c.tipus in ('welcome', 'drop')
      and upper(c.rovid_kod) = any (select upper(btrim(k)) from unnest(p_kodok) k)
      and c.visszaadva is null
      and c.bevaltva is null
      and (c.kod is null or c.felfedve is null)
      and c.lejarat > now()
      and u.email is not null
      and not p.tesztelo
  ),
  naplozott as (
    insert into public.egyszeri_kuldesek (igenyles_id, kampany)
    select id, p_kampany from ervenyes
    on conflict (igenyles_id, kampany) do nothing
    returning igenyles_id
  )
  select coalesce(json_agg(json_build_object('igenyles', e.id, 'email', e.email, 'keresztnev', e.first_name)), '[]'::json)
  into v_lista
  from ervenyes e join naplozott n on n.igenyles_id = e.id;

  return json_build_object('lista', v_lista);
end;
$$;
revoke execute on function public.egyszeri_kuldes_lista(text, text, text, text[]) from public;
grant execute on function public.egyszeri_kuldes_lista(text, text, text, text[]) to anon;

-- 5. Sikertelen kuldes: a naplo vissza
create or replace function public.egyszeri_kuldes_sikertelen(p_token text, p_kampany text, p_igenyles uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.emlekezteto_token_ervenyes(p_token) then
    return json_build_object('hiba', 'nincs_jogosultsag');
  end if;
  delete from public.egyszeri_kuldesek where igenyles_id = p_igenyles and kampany = p_kampany;
  return json_build_object('statusz', 'ok');
end;
$$;
revoke execute on function public.egyszeri_kuldes_sikertelen(text, text, uuid) from public;
grant execute on function public.egyszeri_kuldes_sikertelen(text, text, uuid) to anon;

-- 6. Ellenorzes (csak olvas)
select json_build_object(
  'tabla', to_regclass('public.egyszeri_kuldesek') is not null,
  'anon_olvashat', has_table_privilege('anon', 'public.egyszeri_kuldesek', 'select'),
  'balta_1130', (select count(*) from public.egyszeri_kuldesek where kampany = 'balta-1130'),
  'szimulalt_ido_maradt', (select count(*) from public.emlekeztetok where kuldve = timestamptz '2026-12-02 08:00:00 Europe/Budapest'),
  'token_nelkul', public.egyszeri_kuldes_lista('rossz-token', 'x', 'baltadobalas', array['X'])
) as egyszeri_kuldes;
