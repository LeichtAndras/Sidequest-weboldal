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
-- 2026-12-11: a Beváltások sor vegen uj oszlop: 2. emlékeztető kiküldve
-- (emlekeztetok_masodik, supabase/magic_rooms_ajandek.sql). ELESBEN 2026-12-11 (rollbackes proba utan).
-- 2026-12-10: uj kulcs esemeny_jelentkezok (ful: Web – Esemény jelentkezők) es
-- Osszesito 30. sor; a supabase/esemenyek.sql UTAN kell futtatni.
-- 2026-12-08: Osszesito 22-29. sor: drop tolcser; a supabase/padel_felfedes.sql
-- UTAN kell futtatni.
-- 2026-12-07: Osszesito 21. sor: Megosztás (kattintasok gomb = 'megosztas'); a
-- supabase/foglalas_megosztas.sql UTAN kell futtatni.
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
    -- 2026-12-08: drop tolcser (supabase/padel_felfedes.sql)
    union all select (d.ido at time zone 'Europe/Budapest')::date, 'd_' || d.lepes
      from public.drop_tolcser d
    -- 2026-12-10: esemeny elojelentkezesek (aktiv, tesztelo nelkul; supabase/esemenyek.sql)
    union all select (j.letrehozva at time zone 'Europe/Budapest')::date, 'esem_jel'
      from public.esemeny_jelentkezesek j join public.profiles p on p.id = j.user_id
      where j.lemondva is null and not p.tesztelo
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
                      'katt_foglalas','katt_masolas','f_popup_shown','f_registration_started','reg_funnel',
                      'katt_megosztas',
                      'd_kartya_latta','d_igenylem','d_belepes_indult','d_belepes_kesz',
                      'd_igenyles_kesz','d_felfedve','d_foglalj_most','d_megosztas',
                      'esem_jel']) as s(m)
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
    (14, 'reg_funnel', 'Regisztráció kész'),
    -- 2026-12-07: "Küldd el a haverodnak" sikeres megosztas (a 20. sor utan, a vegen)
    (21, 'katt_megosztas', 'Megosztás'),
    -- 2026-12-08: drop tolcser, lepesenkent (a vegen)
    (22, 'd_kartya_latta', 'Drop: kártya látta'),
    (23, 'd_igenylem', 'Drop: Igénylem koppintás'),
    (24, 'd_belepes_indult', 'Drop: belépés elkezdve'),
    (25, 'd_belepes_kesz', 'Drop: belépés kész'),
    (26, 'd_igenyles_kesz', 'Drop: igénylés kész'),
    (27, 'd_felfedve', 'Drop: kód felfedve'),
    (28, 'd_foglalj_most', 'Drop: Foglalj most'),
    (29, 'd_megosztas', 'Drop: megosztás'),
    -- 2026-12-10: esemeny elojelentkezes (aktiv), a vegen
    (30, 'esem_jel', 'Esemény előjelentkezés (aktív)')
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
                        select x.kuldve from public.egyszeri_kuldesek x where x.igenyles_id = c.id) k), ''),
        -- 2026-12-11: masodik emlekezteto (Magic Rooms: 1 nappal a lejarat elott), a vegen
        coalesce((select to_char(m.kuldve at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI')
                  from public.emlekeztetok_masodik m where m.igenyles_id = c.id and not m.teszt), '')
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

    -- 2026-12-10: esemeny elojelentkezesek, nev es e-mail nelkul (a neves
    -- belepteto lista csak az adminban), tesztelo fiokok nelkul, legujabb elol
    'esemeny_jelentkezok', (
      select coalesce(json_agg(json_build_array(
        e.nev,
        'U-' || upper(substr(md5(j.user_id::text), 1, 6)),
        to_char(j.letrehozva at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'),
        case when j.lemondva is null then 'aktív' else 'lemondva' end,
        coalesce(to_char(j.lemondva at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'), ''),
        coalesce(j.utm_source, ''), coalesce(j.utm_medium, ''), coalesce(j.utm_campaign, ''),
        coalesce(j.utm_content, ''), coalesce(j.utm_term, ''), coalesce(j.hivatkozo, '')
      ) order by j.letrehozva desc), '[]'::json)
      from public.esemeny_jelentkezesek j
      join public.esemenyek e on e.slug = j.esemeny_slug
      join public.profiles p on p.id = j.user_id
      where not p.tesztelo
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
