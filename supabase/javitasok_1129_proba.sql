-- PROBA (javitasok_1129.sql + sheet_export.sql): a vegen rollback, semmi nem marad.
begin;
-- 1. Padel King keret
update public.offers set keret = 17 where nev = 'padel-king-drop-2026-12-playtomic' and keret <> 17;

-- 2. Felfedes
alter table public.claims add column if not exists felfedve timestamptz;
update public.claims set felfedve = igenyelve where kod is not null and felfedve is null;

-- 3. A sajat online kod felfedese
create or replace function public.kod_felfedese(p_igenyles uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.claims%rowtype;
begin
  if v_uid is null then
    return json_build_object('statusz', 'nincs_belepve');
  end if;
  select * into v_c from public.claims where id = p_igenyles and user_id = v_uid for update;
  if not found or v_c.kod is null then
    return json_build_object('statusz', 'nincs_igenyles');
  end if;
  if v_c.visszaadva is not null then
    return json_build_object('statusz', 'mar_visszaadva');
  end if;
  if v_c.felfedve is null then
    update public.claims set felfedve = now() where id = v_c.id returning * into v_c;
  end if;
  return json_build_object('statusz', 'ok', 'kod', v_c.kod, 'felfedve', v_c.felfedve);
end;
$$;
revoke execute on function public.kod_felfedese(uuid) from public, anon;
grant execute on function public.kod_felfedese(uuid) to authenticated;

-- 4. Drop igenyles (a padel_playtomic.sql valtozata + felfedve)
create or replace function public.drop_igenyles(p_ajanlat bigint)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_o public.offers%rowtype;
  v_partner text;
  v_kod public.code_pool%rowtype;
  v_c public.claims%rowtype;
  v_elozo public.claims%rowtype;
  v_ujra timestamptz;
  v_lejarat timestamptz;
  v_ma date := (now() at time zone 'Europe/Budapest')::date;
begin
  if v_uid is null then
    return json_build_object('statusz', 'nincs_belepve');
  end if;

  if not exists (select 1 from public.profiles where id = v_uid) then
    return json_build_object('statusz', 'nincs_profil');
  end if;

  -- Az ajanlat sora zarolva: a dropra erkezo igenylesek egymas utan futnak
  select * into v_o from public.offers where id = p_ajanlat and tipus = 'drop' for update;
  if not found or not v_o.aktiv then
    return json_build_object('statusz', 'nincs_ajanlat');
  end if;

  select name into v_partner from public.partners where slug = v_o.partner_slug and active;
  if v_partner is null then
    return json_build_object('statusz', 'nincs_ajanlat');
  end if;

  if not public.uj_jogosult(v_uid, v_o.partner_slug) then
    return json_build_object('statusz', 'nem_elerheto');
  end if;

  if now() < v_o.drop_kezdes then
    return json_build_object('statusz', 'meg_nem_indult');
  end if;

  if now() >= v_o.drop_vege then
    return json_build_object('statusz', 'lezarult');
  end if;

  if v_o.varakozas_ora is null then
    -- Regi drop: fiokonkent egyszer
    if exists (select 1 from public.claims where user_id = v_uid and offer_id = v_o.id) then
      return json_build_object('statusz', 'mar_igenyelted');
    end if;
  else
    -- Ismetelheto drop: egyszerre egy aktiv kod a partner osszes dropjabol
    -- (pl. a regi telefonos Padel King igenyles is szamit); a hasznalat, a
    -- lejarat vagy a visszaadas utan varakozas (pl. 24 ora).
    select c.* into v_elozo
    from public.claims c
    join public.offers o on o.id = c.offer_id
    where c.user_id = v_uid and o.partner_slug = v_o.partner_slug and o.tipus = 'drop'
    order by c.igenyelve desc
    limit 1;
    if found then
      if v_elozo.kod is not null then
        -- Online kod: a kiadas nem beváltás, a kod a lejaratig aktiv
        if v_elozo.visszaadva is null and v_elozo.lejarat > now() then
          return json_build_object('statusz', 'van_aktiv', 'lejarat', v_elozo.lejarat);
        end if;
        v_ujra := coalesce(v_elozo.visszaadva, v_elozo.lejarat) + make_interval(hours => v_o.varakozas_ora);
      else
        if v_elozo.visszaadva is null and v_elozo.bevaltva is null and v_elozo.lejarat > now() then
          return json_build_object('statusz', 'van_aktiv', 'lejarat', v_elozo.lejarat);
        end if;
        v_ujra := least(coalesce(v_elozo.bevaltva, v_elozo.visszaadva, v_elozo.lejarat), now())
          + make_interval(hours => v_o.varakozas_ora);
      end if;
      if now() < v_ujra then
        return json_build_object('statusz', 'varakozas', 'ujra', v_ujra);
      end if;
    end if;
  end if;

  if public.ajanlat_szabad(v_o.id) < 1 then
    return json_build_object('statusz', 'elfogyott');
  end if;

  if v_o.mod = 'online_kod' and v_o.kozos_kod is not null then
    -- Kozos kod (pl. SIDEQUEST40): igenyles utan latszik, kodbank nelkul
    v_kod.code := v_o.kozos_kod;
  elsif v_o.mod = 'online_kod' then
    select * into v_kod
    from public.code_pool
    where partner_slug = v_o.partner_slug and tipus = 'drop' and assigned_at is null
      and (valid_until is null or valid_until >= v_ma)
    order by valid_until nulls last, id
    limit 1
    for update skip locked;

    if not found then
      return json_build_object('statusz', 'elfogyott');
    end if;

    update public.code_pool set assigned_to = v_uid, assigned_at = now() where id = v_kod.id;
  end if;

  v_lejarat := case when v_o.mod = 'online_kod'
    then coalesce((v_kod.valid_until + 1)::timestamp at time zone 'Europe/Budapest',
                  now() + make_interval(days => v_o.ervenyes_nap))
    else now() + make_interval(days => v_o.ervenyes_nap) end;

  begin
    insert into public.claims (user_id, offer_id, partner_slug, tipus, szoveg, bevaltva, lejarat, kod, ismetelheto, felfedve)
    values (
      v_uid, v_o.id, v_o.partner_slug, 'drop', v_o.szoveg,
      case when v_o.mod = 'online_kod' then now() end,
      case
        -- Ismetelheto drop: az igenylestol szamitott napok, de legkesobb a
        -- beváltási ablak vege (pl. jan. 17. 23:59:59)
        when v_o.varakozas_ora is not null then least(v_lejarat, coalesce(v_o.bevalthato_ig, v_lejarat))
        -- Regi drop: ha fix beváltási vege van (pl. dec. 20. 23:59), az a lejarat
        else coalesce(v_o.bevalthato_ig, v_lejarat)
      end,
      v_kod.code,
      v_o.varakozas_ora is not null,
      -- Az online drop kod az igenyles utan rogton latszik (Padel King): fel van fedve
      case when v_o.mod = 'online_kod' then now() end
    )
    returning * into v_c;
  exception when unique_violation then
    return json_build_object('statusz', 'mar_igenyelted');
  end;

  return json_build_object(
    'statusz', 'ok',
    'id', v_c.id,
    'partner', v_partner,
    'szoveg', v_c.szoveg,
    'mod', v_o.mod,
    'kod', v_c.kod,
    'lejarat', v_c.lejarat
  );
end;
$$;
revoke execute on function public.drop_igenyles(bigint) from public, anon;
grant execute on function public.drop_igenyles(bigint) to authenticated;

-- 5. Visszaadas: a felfedett online kod nem adhato vissza
create or replace function public.visszaadas(p_igenyles uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.claims%rowtype;
  v_o public.offers%rowtype;
begin
  if v_uid is null then
    return json_build_object('statusz', 'nincs_belepve');
  end if;

  select * into v_c from public.claims where id = p_igenyles and user_id = v_uid and tipus in ('drop', 'welcome');
  if not found then
    return json_build_object('statusz', 'nincs_igenyles');
  end if;

  -- Ugyanaz a zarolasi sorrend, mint az igenylesnel: elobb a user (welcome),
  -- aztan az ajanlat, vegul az igenyles
  if v_c.tipus = 'welcome' then
    perform pg_advisory_xact_lock(hashtext('welcome|' || v_uid::text));
  end if;
  select * into v_o from public.offers where id = v_c.offer_id for update;
  select * into v_c from public.claims where id = p_igenyles for update;

  if v_c.visszaadva is not null then
    return json_build_object('statusz', 'mar_visszaadva');
  end if;
  if v_c.lejarat <= now() then
    return json_build_object('statusz', 'lejart');
  end if;
  -- Beváltott nem adhato vissza. Welcome-nal a kodbanki online kod kiadasa
  -- beváltás (bevaltva ki van toltve); a kozos online kod (Pixity) nem, az
  -- visszaadhato. Dropnal a kozos online kod visszaadhato, az egyedi
  -- (kodbanki, pl. Playtomic) nem: a user mar latta es felhasznalhatta.
  if v_c.bevaltva is not null
     and (v_c.tipus = 'welcome' or v_c.kod is null or v_o.kozos_kod is distinct from v_c.kod) then
    return json_build_object('statusz', 'mar_bevaltva');
  end if;
  -- A felfedett online kod ("Mutasd a kódom") nem adhato vissza: masolas nelkul
  -- is leolvashato, a user felhasznalhatta
  if v_c.kod is not null and v_c.felfedve is not null then
    return json_build_object('statusz', 'mar_felfedve');
  end if;

  update public.claims set visszaadva = now() where id = v_c.id;

  -- Egyedi kodbanki kod vissza a bankba (kozos kodnal nincs mit)
  if v_c.kod is not null and v_o.kozos_kod is distinct from v_c.kod then
    update public.code_pool set assigned_to = null, assigned_at = null
    where partner_slug = v_c.partner_slug and code = v_c.kod and assigned_to = v_uid;
  end if;

  return json_build_object('statusz', 'ok', 'szabad', public.ajanlat_szabad(v_o.id));
end;
$$;
revoke execute on function public.visszaadas(uuid) from public, anon;
grant execute on function public.visszaadas(uuid) to authenticated;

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
        case when user_id is null then 'nem' else 'igen' end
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
        case when o.aktiv then public.ajanlat_szabad(o.id) end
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

-- Ideiglenes felhasznalo
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
values ('7e57e57e-0000-4000-8000-0000000000b1', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'felfedes-proba@example.invalid', now(), now());
insert into public.profiles (id, first_name, age_16_confirmed_at, privacy_accepted_at, tesztelo)
values ('7e57e57e-0000-4000-8000-0000000000b1', 'Proba', now(), now(), false);
select set_config('request.jwt.claims', json_build_object('sub', '7e57e57e-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);

create temp table e (n serial, eset text, vart text, kapott text) on commit drop;
create temp table v (k text primary key, j json) on commit drop;

insert into e (eset, vart, kapott) select 'Padel keret / szabad / kodbank', '17 17 17',
  (select keret || ' ' || public.ajanlat_szabad(id) || ' ' || (select count(*) from public.code_pool k where k.partner_slug = o.partner_slug and k.tipus = 'drop' and k.assigned_at is null)
   from public.offers o where nev = 'padel-king-drop-2026-12-playtomic');
insert into e (eset, vart, kapott) select 'Meglevo online kodok mind felfedve', '0',
  (select count(*) from public.claims where kod is not null and felfedve is null and user_id <> '7e57e57e-0000-4000-8000-0000000000b1')::text;

-- A: Pixity ajandek kod, meg nem felfedve -> visszaadhato
insert into public.claims (user_id, offer_id, partner_slug, tipus, szoveg, lejarat, kod)
select '7e57e57e-0000-4000-8000-0000000000b1', id, 'pixity', 'welcome', szoveg, now() + interval '7 days', 'PROBA-KOZOS'
from public.offers where partner_slug = 'pixity' and tipus = 'welcome' and aktiv;
insert into v select 'a', public.visszaadas((select id from public.claims where user_id = '7e57e57e-0000-4000-8000-0000000000b1' and tipus = 'welcome' order by igenyelve limit 1));
insert into e (eset, vart, kapott) select 'Nem felfedett ajandek kod visszaadasa', 'ok', (select j->>'statusz' from v where k = 'a');

-- B: uj ajandek kod, felfedes, aztan visszaadas -> tiltva
insert into public.claims (user_id, offer_id, partner_slug, tipus, szoveg, lejarat, kod)
select '7e57e57e-0000-4000-8000-0000000000b1', id, 'pixity', 'welcome', szoveg, now() + interval '7 days', 'PROBA-KOZOS'
from public.offers where partner_slug = 'pixity' and tipus = 'welcome' and aktiv;
select set_config('sq.b', (select id::text from public.claims where user_id = '7e57e57e-0000-4000-8000-0000000000b1' and tipus = 'welcome' and visszaadva is null), true);
insert into v select 'f1', public.kod_felfedese(current_setting('sq.b')::uuid);
insert into e (eset, vart, kapott) select 'Felfedes', 'ok PROBA-KOZOS', (select (j->>'statusz') || ' ' || (j->>'kod') from v where k = 'f1');
insert into v select 'f2', public.kod_felfedese(current_setting('sq.b')::uuid);
insert into e (eset, vart, kapott) select 'Masodik felfedes: az elso ideje marad', 'true',
  ((select j->>'felfedve' from v where k = 'f1') = (select j->>'felfedve' from v where k = 'f2'))::text;
insert into v select 'b', public.visszaadas(current_setting('sq.b')::uuid);
insert into e (eset, vart, kapott) select 'Felfedett kod visszaadasa', 'mar_felfedve', (select j->>'statusz' from v where k = 'b');

-- Mas igenylesere nem lehet felfedni
insert into v select 'idegen', public.kod_felfedese((select id from public.claims where kod is not null and user_id <> '7e57e57e-0000-4000-8000-0000000000b1' limit 1));
insert into e (eset, vart, kapott) select 'Mas kodjanak felfedese', 'nincs_igenyles', (select j->>'statusz' from v where k = 'idegen');

-- Padel drop: az egyedi kod az igenylessel fel van fedve
insert into v select 'p', public.drop_igenyles((select id from public.offers where nev = 'padel-king-drop-2026-12-playtomic'));
insert into e (eset, vart, kapott) select 'Padel igenyles: felfedve', 'ok true',
  (select (j->>'statusz') || ' ' || ((select felfedve is not null from public.claims where id = (j->>'id')::uuid))::text from v where k = 'p');
insert into e (eset, vart, kapott) select 'Padel szabad igenyles utan (keret 17)', '16',
  public.ajanlat_szabad((select id from public.offers where nev = 'padel-king-drop-2026-12-playtomic'))::text;

-- Sheet export: online kod kiadva es a funnel szazalek
create temp table tok on commit drop as select public.export_token_uj('proba') as t;
create temp table ki on commit drop as select public.sheet_export((select t from tok)) as x;
insert into e (eset, vart, kapott) select 'Sheet: Online kód kiadva (összesen) >= 6', 'true',
  ((select (r->>4)::int from ki, json_array_elements(x->'osszesito') r where r->>0 = 'Online kód kiadva') >= 6)::text;
insert into e (eset, vart, kapott) select 'Sheet: Elkezdte → kész % <= 100', 'true',
  ((select coalesce((r->>4)::numeric, 0) from ki, json_array_elements(x->'osszesito') r where r->>0 = 'Elkezdte → kész %') <= 100)::text;
insert into e (eset, vart, kapott) select 'Sheet: funnel sorok (popup / elkezdte / kesz / %)', 'info',
  (select string_agg((r->>0) || ' ' || (r->>4), ' | ') from ki, json_array_elements(x->'osszesito') r where r->>0 in ('Popup megjelent', 'Regisztráció elkezdve', 'Regisztráció kész', 'Elkezdte → kész %', 'Popup → kész %', 'Online kód kiadva', 'Regisztrációk'));

select json_agg(json_build_object('n', n, 'eset', eset, 'vart', vart, 'kapott', kapott, 'rendben', vart = 'info' or kapott = vart) order by n) as eredmeny,
       count(*) filter (where not (vart = 'info' or kapott = vart)) as hibas
from e;

rollback;
