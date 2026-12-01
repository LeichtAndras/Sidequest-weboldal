-- ROLLBACKES PROBA: supabase/egyszeri_kuldes.sql + supabase/sheet_export.sql,
-- a vegen rollback, semmi nem marad meg. E-mail cimet nem ir ki.
begin;
-- =====================================================================
-- Egyszeri (kezi) e-mail kampanyok naploja, 2026-12-01. MEG NEM FUTOTT:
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

-- =====================================================================
-- Supabase -> Google Sheets export (csak olvas). 2026-11-28.
--
-- A Sheet ("SideQuest bevaltasok") Apps Scriptje (scripts/sheet/WebExport.gs)
-- orankent meghivja a sheet_export(p_token) fuggvenyt az anon kulccsal es
-- egy kulon export tokennel. Service key sehol nincs.
--
--   1. export_tokenek: a tokenek SHA-256 hash-e (maga a token sehol nincs
--      tarolva). RLS, senki nem olvashatja kivulrol.
--   2. export_token_uj(nev): uj token, CSAK az SQL szerkesztobol futtathato.
--      A tokent egyszer mutatja meg; azt kell a Script Properties-be irni.
--      Visszavonas: delete from public.export_tokenek where nev = '...';
--   3. sheet_export(p_token): ervenyes tokennel egy JSON a 6 ful soraival.
--      Csak olvas (stable). Tesztelok es PROBA ajanlatok / partnerek nelkul,
--      e-mail es nev nelkul, budapesti idovel.
--
-- Tobbszor is lefuttathato.
--
-- 2026-11-29: "Online kód kiadva" a felfedest is szamolja (claims.felfedve,
-- supabase/javitasok_1129.sql), es a funnel "Regisztráció kész" sora csak a
-- funnel meres indulasa utani regisztraciokat (nem lehet 100% folott).
-- Kesobb (emlekezteto): Beváltások ket uj oszlop a vegen (Felfedve,
-- Emlékeztető kiküldve), uj kulcs: emlekeztetok; lezart dropnal nincs keszlet.
-- 2026-12-01: a kezi kampanyok (egyszeri_kuldesek) is latszanak; a
-- supabase/egyszeri_kuldes.sql UTAN kell futtatni.
-- A supabase/emlekezteto.sql UTAN kell futtatni (az emlekeztetok tabla miatt).
-- 2026-11-30: uj kulcs osztalykeresek (ful: Osztálykérések); a supabase/
-- osztalyprogram.sql UTAN kell futtatni.
-- =====================================================================

-- 1. Tokenek (csak hash)
create table if not exists public.export_tokenek (
  id bigint generated always as identity primary key,
  nev text not null unique,
  token_hash text not null unique,
  letrehozva timestamptz not null default now()
);
alter table public.export_tokenek enable row level security;
revoke all on public.export_tokenek from public, anon, authenticated;

-- 2. Uj token (csak az SQL szerkesztobol: anon / authenticated nem hivhatja)
create or replace function public.export_token_uj(p_nev text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  delete from public.export_tokenek where nev = p_nev;
  insert into public.export_tokenek (nev, token_hash)
  values (p_nev, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'));
  return v_token;
end;
$$;
revoke execute on function public.export_token_uj(text) from public, anon, authenticated;

-- 3. Az export
create or replace function public.sheet_export(p_token text)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ma date := (now() at time zone 'Europe/Budapest')::date;
  v_eredmeny json;
begin
  if p_token is null or not exists (
    select 1 from public.export_tokenek
    where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
  ) then
    return json_build_object('hiba', 'nincs_jogosultsag');
  end if;

  with
  tesztelo as (select id from public.profiles where tesztelo),
  partner as (select slug, name from public.partners where slug not ilike 'proba%'),
  -- Igenylesek: tesztelok es PROBA nelkul, allapottal es budapesti napokkal
  c as (
    select
      c.*,
      pr.name as partner_nev,
      coalesce(o.mod, p.mode) as mod,
      case
        when c.visszaadva is not null then 'visszaadva'
        when c.bevaltva is not null then 'beváltva'
        when c.lejarat is not null and c.lejarat < now() then 'lejárt'
        else 'igényelve'
      end as allapot,
      (c.igenyelve at time zone 'Europe/Budapest')::date as ig_nap,
      (c.bevaltva at time zone 'Europe/Budapest')::date as bev_nap,
      (c.lejarat at time zone 'Europe/Budapest')::date as lej_nap,
      (c.visszaadva at time zone 'Europe/Budapest')::date as vissza_nap
    from public.claims c
    join partner pr on pr.slug = c.partner_slug
    left join public.offers o on o.id = c.offer_id
    left join public.partners p on p.slug = c.partner_slug
    where (c.user_id is null or c.user_id not in (select id from tesztelo))
      and coalesce(o.nev, '') not ilike 'PROBA%'
  ),
  -- Esemenyek egy oszlopban: (nap, mutato) az osszesitohoz
  esemeny as (
    select (p.created_at at time zone 'Europe/Budapest')::date as nap, 'reg' as m
      from public.profiles p where not p.tesztelo
    union all select bev_nap, 'alap_pult' from c where tipus = 'alap' and mod = 'helyszini' and bevaltva is not null and visszaadva is null
    union all select ig_nap, 'online' from c where tipus = 'alap' and mod = 'online_kod' and kod is not null and visszaadva is null
    -- Online kod kiadva: az ajandek / drop kodjanak felfedese ("Mutasd a kódom")
    union all select (felfedve at time zone 'Europe/Budapest')::date, 'online' from c
      where tipus in ('welcome', 'drop') and kod is not null and felfedve is not null
    union all select ig_nap, 'udv_val' from c where tipus = 'welcome'
    union all select bev_nap, 'udv_bev' from c where tipus = 'welcome' and bevaltva is not null and visszaadva is null
    union all select ig_nap, 'drop_ig' from c where tipus = 'drop'
    union all select bev_nap, 'drop_bev' from c where tipus = 'drop' and bevaltva is not null and visszaadva is null
    union all select lej_nap, 'lejart' from c where allapot = 'lejárt'
    union all select vissza_nap, 'vissza' from c where allapot = 'visszaadva'
    union all select (k.ido at time zone 'Europe/Budapest')::date, 'katt_' || k.gomb
      from public.kattintasok k join partner pr on pr.slug = k.partner_slug
    union all select (f.ido at time zone 'Europe/Budapest')::date, 'f_' || f.esemeny
      from public.funnel_esemenyek f where f.esemeny in ('popup_shown', 'registration_started')
    -- A funnel "kesz" lepese: csak a funnel meres indulasa (az elso esemeny) utani
    -- regisztraciok, kulonben a szazalek tobb lehet 100-nal (a tabla ujraindult)
    union all select (p.created_at at time zone 'Europe/Budapest')::date, 'reg_funnel'
      from public.profiles p
      where not p.tesztelo and p.created_at >= (select min(ido) from public.funnel_esemenyek)
  ),
  idoszak as (
    select m,
      count(*) filter (where nap = v_ma) as ma,
      count(*) filter (where nap > v_ma - 7) as het,
      count(*) filter (where nap >= date_trunc('month', v_ma)::date) as honap,
      count(*) as ossz
    from esemeny group by m
  ),
  ertek as (
    select s.m, coalesce(i.ma, 0) as ma, coalesce(i.het, 0) as het, coalesce(i.honap, 0) as honap, coalesce(i.ossz, 0) as ossz
    from unnest(array['reg','alap_pult','online','udv_val','udv_bev','drop_ig','drop_bev','lejart','vissza',
                      'katt_foglalas','katt_masolas','f_popup_shown','f_registration_started','reg_funnel']) as s(m)
    left join idoszak i on i.m = s.m
  ),
  felirat (sorrend, m, nev) as (values
    (1, 'reg', 'Regisztrációk'),
    (2, 'alap_pult', 'Alap beváltás (pult)'),
    (3, 'online', 'Online kód kiadva'),
    (4, 'udv_val', 'Üdvözlő ajándék választva'),
    (5, 'udv_bev', 'Üdvözlő ajándék beváltva'),
    (6, 'drop_ig', 'Drop igényelve'),
    (7, 'drop_bev', 'Drop beváltva'),
    (8, 'lejart', 'Lejárt'),
    (9, 'vissza', 'Visszaadva'),
    (10, 'katt_foglalas', 'Foglalás link kattintás'),
    (11, 'katt_masolas', 'Kódmásolás kattintás'),
    (12, 'f_popup_shown', 'Popup megjelent'),
    (13, 'f_registration_started', 'Regisztráció elkezdve'),
    (14, 'reg_funnel', 'Regisztráció kész')
  ),
  pct as (
    -- Konverzio szazalekban, idoszakonkent: a = szamlalo, b = nevezo
    select x.nev, x.sorrend,
      round(100.0 * a.ma / nullif(b.ma, 0), 1) as ma,
      round(100.0 * a.het / nullif(b.het, 0), 1) as het,
      round(100.0 * a.honap / nullif(b.honap, 0), 1) as honap,
      round(100.0 * a.ossz / nullif(b.ossz, 0), 1) as ossz
    from (values
      (15, 'Popup → elkezdte %', 'f_registration_started', 'f_popup_shown'),
      (16, 'Elkezdte → kész %', 'reg_funnel', 'f_registration_started'),
      (17, 'Popup → kész %', 'reg_funnel', 'f_popup_shown')
    ) as x(sorrend, nev, szamlalo, nevezo)
    join ertek a on a.m = x.szamlalo
    join ertek b on b.m = x.nevezo
  ),
  -- Welcome igenyles felhasznalonkent (a legutolso)
  welcome as (
    select distinct on (user_id) user_id, partner_nev, allapot
    from c where tipus = 'welcome' and user_id is not null
    order by user_id, igenyelve desc
  )
  select json_build_object(
    'frissitve', to_char(now() at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'),

    'osszesito', (
      select json_agg(sor order by sorrend) from (
        select f.sorrend, json_build_array(f.nev, e.ma, e.het, e.honap, e.ossz) as sor
        from felirat f join ertek e on e.m = f.m
        union all
        select sorrend, json_build_array(nev, ma, het, honap, ossz) from pct
        union all
        select 18, json_build_array('Heti tippek feliratkozók (összesen)', null, null, null,
          (select count(*) from public.profiles where marketing_opt_in and not tesztelo))
        union all
        select 19, json_build_array('Drop értesítőt kér (összesen)', null, null, null,
          (select count(*) from public.profiles where drop_notify and not tesztelo))
      ) x
    ),

    'regisztraciok', (
      select coalesce(json_agg(json_build_array(
        'U-' || upper(substr(md5(p.id::text), 1, 6)),
        to_char(p.created_at at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'),
        case when p.marketing_opt_in then 'igen' else 'nem' end,
        case when p.drop_notify then 'igen' else 'nem' end,
        coalesce(w.partner_nev, ''),
        coalesce(w.allapot, ''),
        (select count(*) from c where c.user_id = p.id and c.bevaltva is not null and c.visszaadva is null)
      ) order by p.created_at desc), '[]'::json)
      from public.profiles p
      left join welcome w on w.user_id = p.id
      where not p.tesztelo
    ),

    'bevaltasok', (
      select coalesce(json_agg(json_build_array(
        to_char(igenyelve at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'),
        coalesce(to_char(bevaltva at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'), ''),
        partner_nev,
        case tipus when 'welcome' then 'üdvözlő' else tipus end,
        case mod when 'helyszini' then 'helyszíni' when 'online_kod' then 'online kód' else coalesce(mod, '') end,
        coalesce(rovid_kod, ''),
        allapot,
        coalesce(to_char(lejarat at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'), ''),
        letszam,
        vegosszeg,
        case when user_id is null then 'nem' else 'igen' end,
        -- Uj oszlopok a vegen (2026-11-29): online kod felfedese, emlekezteto
        coalesce(to_char(felfedve at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'), ''),
        -- 2026-12-01: a kezi kampanyok (egyszeri_kuldesek) is; tobb kuldesnel a legutolso
        coalesce((select to_char(max(k.kuldve) at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI')
                  from (select em.kuldve from public.emlekeztetok em where em.igenyles_id = c.id and not em.teszt
                        union all
                        select x.kuldve from public.egyszeri_kuldesek x where x.igenyles_id = c.id) k), '')
      ) order by igenyelve desc), '[]'::json)
      from c
    ),

    'ajanlatok', (
      select coalesce(json_agg(json_build_array(
        o.szoveg,
        pr.name,
        case o.tipus when 'welcome' then 'üdvözlő' else o.tipus end,
        case when o.aktiv then 'igen' else 'nem' end,
        coalesce(to_char(coalesce(o.igenyelheto_tol, o.drop_kezdes) at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'), ''),
        coalesce(to_char(coalesce(o.igenyelheto_ig, o.drop_vege) at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'), ''),
        o.keret,
        (select count(*) from c where c.offer_id = o.id),
        (select count(*) from c where c.offer_id = o.id and c.allapot = 'beváltva'),
        (select count(*) from c where c.offer_id = o.id and c.allapot = 'lejárt'),
        (select count(*) from c where c.offer_id = o.id and c.allapot = 'visszaadva'),
        -- Lezart (pl. felvaltott) dropnal nincs keszlet
        case when o.aktiv and not (o.tipus = 'drop' and o.drop_vege <= now()) then public.ajanlat_szabad(o.id) end
      ) order by o.aktiv desc, o.tipus, pr.name), '[]'::json)
      from public.offers o
      join partner pr on pr.slug = o.partner_slug
      where o.tipus in ('welcome', 'drop') and o.nev not ilike 'PROBA%'
    ),

    'kattintasok', (
      select coalesce(json_agg(json_build_array(nap, partner_nev, foglalas, masolas, foglalas + masolas)
        order by nap desc, partner_nev), '[]'::json)
      from (
        select to_char((k.ido at time zone 'Europe/Budapest')::date, 'YYYY-MM-DD') as nap, pr.name as partner_nev,
               count(*) filter (where k.gomb = 'foglalas') as foglalas,
               count(*) filter (where k.gomb = 'masolas') as masolas
        from public.kattintasok k join partner pr on pr.slug = k.partner_slug
        group by 1, 2
      ) x
    ),

    -- Emlekeztetok: naponta (a teszt kuldesek nelkul) kiment, utana beváltva / felfedve.
    -- 2026-12-01: a kezi kampanyok (egyszeri_kuldesek) kulon sorban: "YYYY-MM-DD (kézi: kampany)"
    'emlekeztetok', (
      with kuldes as (
        select em.igenyles_id, em.kuldve,
               to_char((em.kuldve at time zone 'Europe/Budapest')::date, 'YYYY-MM-DD') as nap
        from public.emlekeztetok em where not em.teszt
        union all
        select x.igenyles_id, x.kuldve,
               to_char((x.kuldve at time zone 'Europe/Budapest')::date, 'YYYY-MM-DD') || ' (kézi: ' || x.kampany || ')'
        from public.egyszeri_kuldesek x
      )
      select coalesce(json_agg(json_build_array(nap, kuldve, utana, round(100.0 * utana / nullif(kuldve, 0), 1)) order by sorrend, nap desc), '[]'::json)
      from (
        select 1 as sorrend, 'Összesen' as nap, count(*) as kuldve,
               count(*) filter (where cc.bevaltva > k.kuldve or cc.felfedve > k.kuldve) as utana
        from kuldes k join public.claims cc on cc.id = k.igenyles_id
        union all
        select 2, k.nap, count(*),
               count(*) filter (where cc.bevaltva > k.kuldve or cc.felfedve > k.kuldve)
        from kuldes k join public.claims cc on cc.id = k.igenyles_id
        group by k.nap
      ) x
    ),

    -- Osztalyprogram-keresek (/osztalyprogram/): minden mezo, legujabb elol
    'osztalykeresek', (
      select coalesce(json_agg(json_build_array(
        to_char(k.created_at at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'),
        k.iskola_osztaly, k.tanar_nev, k.email, k.telefon,
        array_to_string(k.helyek, ', '), k.letszam,
        public.osztalykeres_idopontok(k.idopontok),
        coalesce(k.megjegyzes, ''), coalesce(k.suli, ''),
        coalesce(to_char(k.email_kiment at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'), '')
      ) order by k.created_at desc), '[]'::json)
      from public.osztalykeresek k
    ),

    'havonta', (
      select coalesce(json_agg(json_build_array(
        honap, partner_nev, alap_pult, online, udv_val, udv_bev, drop_ig, drop_bev,
        alap_pult + online + udv_bev + drop_bev, letszam, vegosszeg, foglalas, masolas
      ) order by honap desc, partner_nev), '[]'::json)
      from (
        select honap, partner_nev,
          count(*) filter (where m = 'alap_pult') as alap_pult,
          count(*) filter (where m = 'online') as online,
          count(*) filter (where m = 'udv_val') as udv_val,
          count(*) filter (where m = 'udv_bev') as udv_bev,
          count(*) filter (where m = 'drop_ig') as drop_ig,
          count(*) filter (where m = 'drop_bev') as drop_bev,
          coalesce(sum(letszam), 0) as letszam,
          coalesce(sum(vegosszeg), 0) as vegosszeg,
          count(*) filter (where m = 'katt_foglalas') as foglalas,
          count(*) filter (where m = 'katt_masolas') as masolas
        from (
          select to_char(bev_nap, 'YYYY-MM') as honap, partner_nev, 'alap_pult' as m, letszam, vegosszeg
            from c where tipus = 'alap' and mod = 'helyszini' and bevaltva is not null and visszaadva is null
          union all select to_char(ig_nap, 'YYYY-MM'), partner_nev, 'online', null, null
            from c where tipus = 'alap' and mod = 'online_kod' and kod is not null and visszaadva is null
          union all select to_char((felfedve at time zone 'Europe/Budapest')::date, 'YYYY-MM'), partner_nev, 'online', null, null
            from c where tipus in ('welcome', 'drop') and kod is not null and felfedve is not null
          union all select to_char(ig_nap, 'YYYY-MM'), partner_nev, 'udv_val', null, null from c where tipus = 'welcome'
          union all select to_char(bev_nap, 'YYYY-MM'), partner_nev, 'udv_bev', letszam, vegosszeg
            from c where tipus = 'welcome' and bevaltva is not null and visszaadva is null
          union all select to_char(ig_nap, 'YYYY-MM'), partner_nev, 'drop_ig', null, null from c where tipus = 'drop'
          union all select to_char(bev_nap, 'YYYY-MM'), partner_nev, 'drop_bev', letszam, vegosszeg
            from c where tipus = 'drop' and bevaltva is not null and visszaadva is null
          union all select to_char((k.ido at time zone 'Europe/Budapest')::date, 'YYYY-MM'), pr.name, 'katt_' || k.gomb, null, null
            from public.kattintasok k join partner pr on pr.slug = k.partner_slug
        ) e
        group by honap, partner_nev
      ) x
    )
  ) into v_eredmeny;

  return v_eredmeny;
end;
$$;
revoke execute on function public.sheet_export(text) from public;
grant execute on function public.sheet_export(text) to anon;

-- 4. Ellenorzes (csak olvas; token nelkul nem ad adatot)
select json_build_object(
  'token_tabla', to_regclass('public.export_tokenek') is not null,
  'tokenek', (select count(*) from public.export_tokenek),
  'token_nelkul', public.sheet_export('rossz-token'),
  'anon_futtathat_exportot', has_function_privilege('anon', 'public.sheet_export(text)', 'execute'),
  'anon_futtathat_tokengyartast', has_function_privilege('anon', 'public.export_token_uj(text)', 'execute')
) as sheet_export;

-- Proba tokenek (a tranzakcion belul; a rollback visszaallitja a regit)
create temp table tok on commit drop as
  select public.export_token_uj('emlekezteto') as t, public.export_token_uj('proba-sheet') as sheet;

create temp table elso on commit drop as
  select public.egyszeri_kuldes_lista((select t from tok), 'balta-1201', 'baltadobalas',
    array['DY5M','EQDV','N9F8','K43J','ECKR','K4KN','XG78','R7GQ','UMEX','RTVZ','JUFU']) as v;
create temp table masodik on commit drop as
  select public.egyszeri_kuldes_lista((select t from tok), 'balta-1201', 'baltadobalas',
    array['DY5M','EQDV','N9F8','K43J','ECKR','K4KN','XG78','R7GQ','UMEX','RTVZ']) as v;
create temp table holnap on commit drop as
  select public.emlekezteto_kovetkezo((select t from tok), null, 50, timestamptz '2026-12-02 08:00:00 Europe/Budapest') as v;
create temp table export on commit drop as
  select public.sheet_export((select sheet from tok)) as v;

select json_build_object(
  'balta_1130_athelyezve', (select count(*) from public.egyszeri_kuldesek where kampany = 'balta-1130'),
  'szimulalt_ido_maradt', (select count(*) from public.emlekeztetok where kuldve = timestamptz '2026-12-02 08:00:00 Europe/Budapest'),
  'ma_cimzett_db', (select json_array_length(v->'lista') from elso),
  'ma_cimzett_nevek', (select json_agg(x->>'keresztnev') from elso, json_array_elements(v->'lista') x),
  'ma_kodok', (select json_agg(c.rovid_kod order by c.rovid_kod) from elso, json_array_elements(v->'lista') x join public.claims c on c.id = (x->>'igenyles')::uuid),
  'ujrafuttatas_db', (select json_array_length(v->'lista') from masodik),
  'holnap_8_balta_db', (select count(*) from holnap, json_array_elements(v->'lista') x where x->>'partner' = 'Baltadobálás'),
  'holnap_8_mas_partner', (select json_agg(x->>'partner') from holnap, json_array_elements(v->'lista') x where x->>'partner' <> 'Baltadobálás'),
  'sheet_balta_emlekezteto', (select json_agg(json_build_array(r->>5, r->>12)) from export, json_array_elements(v->'bevaltasok') r where r->>2 = 'Baltadobálás' and r->>3 = 'üdvözlő'),
  'sheet_emlekeztetok_ful', (select v->'emlekeztetok' from export)
) as proba;
rollback;
