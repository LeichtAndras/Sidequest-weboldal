-- ROLLBACKES PROBA: supabase/pixity_lejarat.sql + supabase/sheet_export.sql.
-- Ideiglenes proba felhasznalo a trigger probajahoz; a vegen rollback.
-- E-mail cimet nem ir ki.
begin;
-- =====================================================================
-- Pixity: nincs hamis lejarat (Fttv. melleklet 7.), 2026-12-02. MEG NEM FUTOTT:
-- elotte rollbackes proba (supabase/pixity_lejarat_proba.sql), eles csak OK utan.
-- Utana a supabase/sheet_export.sql (Osszesito 20. sor: figyelmeztetes).
--
-- A SIDEQUEST40-et a Pixity dec. 20-ig fogadja el, a felfedett kod nem veheto
-- vissza, ezert a dec. 5-i lejarat nem valos.
--   1. A 4 mostani Pixity 40% igenyles lejarata: az ajanlat bevalthato_ig
--      (2026-12-20 23:59:59). A helyuk tovabbra sem ker vissza a keszletbe
--      (felfedett online kod, supabase/pixity_keszlet_emlekezteto.sql).
--   2. Szabaly a jovore: kozos kodos (offers.kozos_kod) ajandeknal es dropnal
--      a FELFEDETT kodu igenyles lejarata soha nem korabbi, mint a partner
--      valodi hatarideje (offers.bevalthato_ig). Felfedeskor a lejarat erre all
--      (trigger a claims tablan: beszuras, lejarat vagy felfedve modositas).
--      A fel nem fedett igenyles a sajat ablakaval el (pl. 7 nap), es lejarat
--      utan ugyanugy visszaker a keszletbe. Igy az emlekezteto is csak valos
--      hataridot irhat.
--   3. Figyelmeztetes: kozos_kod_hibak_szama() (Sheet Osszesito 20. sor) es
--      kozos_kod_hibak() (lista): kozos kodos ajandek / drop partnerhatarido
--      nelkul, vagy olyan igenyles, ami a partner hatarideje elott jarna le.
--   4. egyszeri_kuldes_lista: uj, nem kotelezo p_felfedett_is (a pentek
--      Pixity levelhez: a felfedett kodra is); a lista lejaratot es linket is ad.
-- Tobbszor is lefuttathato.
-- =====================================================================

-- 1. A 4 Pixity igenyles: a partner valodi hatarideje
update public.claims c
set lejarat = o.bevalthato_ig
from public.offers o
where o.id = c.offer_id
  and o.nev = 'pixity-welcome-2026-11'
  and o.bevalthato_ig is not null
  and c.visszaadva is null
  and c.felfedve is not null
  and c.lejarat < o.bevalthato_ig;

-- 2. Szabaly: kozos kodos ajandek / drop lejarata >= a partner hatarideje
create or replace function public.claims_kozos_kod_lejarat()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_o public.offers%rowtype;
begin
  select * into v_o from public.offers where id = new.offer_id;
  -- Csak a felfedett kodnal: felfedeskor (vagy kesobb) a lejarat a partner hatarideje
  if found and v_o.kozos_kod is not null and v_o.tipus in ('welcome', 'drop')
     and v_o.bevalthato_ig is not null and new.felfedve is not null
     and new.lejarat < v_o.bevalthato_ig then
    new.lejarat := v_o.bevalthato_ig;
  end if;
  return new;
end;
$$;
drop trigger if exists claims_kozos_kod_lejarat on public.claims;
create trigger claims_kozos_kod_lejarat
  before insert or update of lejarat, felfedve on public.claims
  for each row execute function public.claims_kozos_kod_lejarat();

-- 3. Figyelmeztetes (csak olvas)
create or replace function public.kozos_kod_hibak()
returns table (ajanlat bigint, nev text, hiba text, db bigint)
language sql
stable
security definer
set search_path = public
as $$
  select o.id, o.nev, 'nincs partnerhatarido (bevalthato_ig)', 1::bigint
  from public.offers o
  where o.kozos_kod is not null and o.tipus in ('welcome', 'drop') and o.aktiv and o.bevalthato_ig is null
  union all
  select o.id, o.nev, 'felfedett kod a partner hatarideje elott jar le', count(*)
  from public.offers o join public.claims c on c.offer_id = o.id
  where o.kozos_kod is not null and o.tipus in ('welcome', 'drop') and o.bevalthato_ig is not null
    and c.visszaadva is null and c.felfedve is not null and c.lejarat > now() and c.lejarat < o.bevalthato_ig
  group by o.id, o.nev
$$;
revoke execute on function public.kozos_kod_hibak() from public, anon, authenticated;

create or replace function public.kozos_kod_hibak_szama()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(db), 0)::bigint from public.kozos_kod_hibak()
$$;
revoke execute on function public.kozos_kod_hibak_szama() from public, anon, authenticated;

-- 4. Kezi kampany: a felfedett online kodra is (nem kotelezo parameter)
drop function if exists public.egyszeri_kuldes_lista(text, text, text, text[]);
create or replace function public.egyszeri_kuldes_lista(
  p_token text,
  p_kampany text,
  p_partner text,
  p_kodok text[],
  p_felfedett_is boolean default false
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
    select c.id, u.email, p.first_name, c.lejarat
    from public.claims c
    join public.profiles p on p.id = c.user_id
    join auth.users u on u.id = c.user_id
    where c.partner_slug = p_partner
      and c.tipus in ('welcome', 'drop')
      and upper(c.rovid_kod) = any (select upper(btrim(k)) from unnest(p_kodok) k)
      and c.visszaadva is null
      and c.bevaltva is null
      -- online kod: alapbol csak a meg fel nem fedett; p_felfedett_is: a felfedett is (pl. Pixity kozos kod)
      and (c.kod is null or c.felfedve is null or p_felfedett_is)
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
  select coalesce(json_agg(json_build_object('igenyles', e.id, 'email', e.email, 'keresztnev', e.first_name,
           'lejarat_iso', e.lejarat, 'link', 'https://sidequestbp.hu/fiokom/#kod-' || e.id)), '[]'::json)
  into v_lista
  from ervenyes e join naplozott n on n.igenyles_id = e.id;

  return json_build_object('lista', v_lista);
end;
$$;
revoke execute on function public.egyszeri_kuldes_lista(text, text, text, text[], boolean) from public;
grant execute on function public.egyszeri_kuldes_lista(text, text, text, text[], boolean) to anon;

-- 5. Ellenorzes (csak olvas)
select json_build_object(
  'pixity_lejaratok', (select json_agg(to_char(c.lejarat at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI') order by c.igenyelve)
                       from public.claims c join public.offers o on o.id = c.offer_id where o.nev = 'pixity-welcome-2026-11'),
  'pixity_szabad', (select public.ajanlat_szabad(id) from public.offers where nev = 'pixity-welcome-2026-11'),
  'figyelmeztetes', public.kozos_kod_hibak_szama(),
  'token_nelkul', public.egyszeri_kuldes_lista('rossz-token', 'x', 'pixity', array['X'])
) as pixity_lejarat;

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
-- 2026-12-02: Osszesito 20. sor: kozos kod lejarat figyelmeztetes; a
-- supabase/pixity_lejarat.sql UTAN kell futtatni.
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
        union all
        -- 2026-12-02: kozos kodos igenyles a partner hataridejenel korabban jarna le,
        -- vagy kozos kodos ajandek / drop partnerhatarido nelkul. 0 = rendben.
        select 20, json_build_array('FIGYELMEZTETÉS: közös kód lejárata (0 = rendben)', null, null, null,
          public.kozos_kod_hibak_szama())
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

-- ===== Ellenorzes =====
create temp table t on commit drop as select gen_random_uuid() as uid;
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
select uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'proba-' || left(uid::text, 8) || '@example.com', now(), now() from t;
insert into public.profiles (id, first_name, age_16_confirmed_at, privacy_accepted_at)
select uid, 'Próba', now(), now() from t on conflict (id) do update set first_name = excluded.first_name;

create temp table elotte on commit drop as select public.ajanlat_felhasznalt(24) as felh;

-- Kozos kod (Pixity 24): A = fel nem fedett, 7 nap; B = fel nem fedett, lejart; H = helyszini (Balta 25), 7 nap
create temp table pr on commit drop as
with a as (
  insert into public.claims (user_id, offer_id, partner_slug, tipus, szoveg, lejarat, kod)
  select uid, 24, 'pixity', 'welcome', 'PROBA-A', now() + interval '7 days', 'PROBA' from t returning id, lejarat
), b as (
  insert into public.claims (user_id, offer_id, partner_slug, tipus, szoveg, igenyelve, lejarat, kod)
  select uid, 24, 'pixity', 'welcome', 'PROBA-B', now() - interval '8 days', now() - interval '1 hour', 'PROBA' from t returning id
), h as (
  insert into public.claims (user_id, offer_id, partner_slug, tipus, szoveg, lejarat)
  select uid, 25, 'baltadobalas', 'welcome', 'PROBA-H', now() + interval '7 days' from t returning id, lejarat
)
select (select id from a) as a_id, (select lejarat from a) as a_lejarat_beszuraskor,
       (select id from b) as b_id, (select id from h) as h_id, (select lejarat from h) as h_lejarat;
create temp table kozben on commit drop as select public.ajanlat_felhasznalt(24) as felh;
-- A felfedese (ugyanugy, mint a kod_felfedese: felfedve = now())
update public.claims set felfedve = now() where id = (select a_id from pr);
-- H: a helyszini ajanlatnal a felfedve nem szamit (nincs kozos kod)
update public.claims set felfedve = now() where id = (select h_id from pr);

create temp table tok on commit drop as
  select public.export_token_uj('emlekezteto') as t, public.export_token_uj('proba-sheet') as sheet;
create temp table pentek on commit drop as
  select public.egyszeri_kuldes_lista((select t from tok), 'pixity-1204', 'pixity', array['JZ74','8PP4','52YE','8BGV'], true) as v;
create temp table pentek2 on commit drop as
  select public.egyszeri_kuldes_lista((select t from tok), 'pixity-1204', 'pixity', array['JZ74','8PP4','52YE','8BGV'], true) as v;
create temp table regi_hivas on commit drop as
  select public.egyszeri_kuldes_lista((select t from tok), 'proba-x', 'pixity', array['JZ74','8PP4','52YE','8BGV']) as v;
-- Automatikus emlekezteto dec. 16-20. kozott (a sorrend szamit: a lista egyben jelol).
-- A 4 valodi: mar kapott (ma 08:25, emlekeztetok) -> semmi. A proba "A" (felfedett,
-- lejarat dec. 20. 23:59:59, 4 napos szabaly): egyszer, dec. 17. 08:25-kor.
create temp table em (nap text, v json) on commit drop;
insert into em select '12-16', public.emlekezteto_kovetkezo((select t from tok), null, 50, timestamptz '2026-12-16 08:25:00 Europe/Budapest');
insert into em select '12-17', public.emlekezteto_kovetkezo((select t from tok), null, 50, timestamptz '2026-12-17 08:25:00 Europe/Budapest');
insert into em select '12-19', public.emlekezteto_kovetkezo((select t from tok), null, 50, timestamptz '2026-12-19 08:25:00 Europe/Budapest');
insert into em select '12-20', public.emlekezteto_kovetkezo((select t from tok), null, 50, timestamptz '2026-12-20 08:25:00 Europe/Budapest');
create temp table export on commit drop as select public.sheet_export((select sheet from tok)) as v;

select json_build_object(
  'valodi_4_lejarat', (select json_agg(to_char(c.lejarat at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI') order by c.igenyelve)
                       from public.claims c where c.offer_id = 24 and c.rovid_kod in ('JZ74','8PP4','52YE','8BGV')),
  'pixity_szabad', (select public.ajanlat_szabad(24)),
  'trigger', json_build_object(
     'A_felfedetlen_beszuraskor_7_nap', (select (a_lejarat_beszuraskor - now()) between interval '6 days 23 hours' and interval '7 days 1 hour' from pr),
     'A_felfedes_utan', (select to_char(lejarat at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI') from public.claims where id = (select a_id from pr)),
     'B_lejart_felfedetlen_lejarat_valtozatlan', (select lejarat < now() from public.claims where id = (select b_id from pr)),
     'H_helyszini_valtozatlan', (select c.lejarat = pr.h_lejarat from public.claims c, pr where c.id = pr.h_id)),
  'felhasznalt_24', json_build_object('elotte', (select felh from elotte), 'A_es_B_utan', (select felh from kozben),
     'magyarazat', 'A (aktiv) +1, B (lejart, fel nem fedett) +0: visszament a keszletbe'),
  'figyelmeztetes', public.kozos_kod_hibak_szama(),
  'pentek_db', (select json_array_length(v->'lista') from pentek),
  'pentek', (select json_agg(json_build_object('keresztnev', x->>'keresztnev', 'lejarat', to_char((x->>'lejarat_iso')::timestamptz at time zone 'Europe/Budapest', 'MM-DD HH24:MI'))) from pentek, json_array_elements(v->'lista') x),
  'pentek_ujra_db', (select json_array_length(v->'lista') from pentek2),
  'regi_hivas_db', (select json_array_length(v->'lista') from regi_hivas),
  'valodi_4_mar_emlekeztetve', (select count(*) from public.emlekeztetok e join public.claims c on c.id = e.igenyles_id
                                where c.rovid_kod in ('JZ74','8PP4','52YE','8BGV') and c.offer_id = 24 and not e.teszt),
  'automatikus_dec16_20', (select json_object_agg(nap, json_build_object(
       'valodi_pixity', (select count(*) from json_array_elements(v->'lista') x where x->>'partner' = 'Pixity' and x->>'keresztnev' <> 'Próba'),
       'proba_A', (select count(*) from json_array_elements(v->'lista') x where x->>'keresztnev' = 'Próba'))) from em),
  'sheet_osszesito_20', (select r from export, json_array_elements(v->'osszesito') r where r->>0 like 'FIGYELMEZTET%'),
  'sheet_pixity_lejarat', (select json_agg(r->>7) from export, json_array_elements(v->'bevaltasok') r where r->>2 = 'Pixity')
) as proba;
rollback;
