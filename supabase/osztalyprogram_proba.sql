-- PROBA (osztalyprogram.sql + sheet_export.sql): a vegen rollback, semmi nem marad.
begin;
-- 1. A keresek
create table if not exists public.osztalykeresek (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  iskola_osztaly text not null check (char_length(btrim(iskola_osztaly)) between 2 and 120),
  tanar_nev text not null check (char_length(btrim(tanar_nev)) between 2 and 80),
  email text not null check (char_length(email) <= 160 and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  telefon text not null check (char_length(btrim(telefon)) between 6 and 30),
  helyek text[] not null check (cardinality(helyek) between 1 and 12),
  letszam integer check (letszam is null or letszam between 1 and 500),
  idopontok jsonb not null,
  megjegyzes text check (megjegyzes is null or char_length(megjegyzes) <= 1500),
  suli text check (suli is null or suli ~ '^[a-z0-9-]{1,40}$'),
  ip_hash text,
  email_kiment timestamptz
);
alter table public.osztalykeresek enable row level security;
revoke all on public.osztalykeresek from public, anon, authenticated;
create index if not exists osztalykeresek_ido on public.osztalykeresek (created_at);

-- 2. Bekuldes (belepes nelkul)
create or replace function public.osztalykeres_bekuldes(p_adat json)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ma date := (now() at time zone 'Europe/Budapest')::date;
  v_iskola text := btrim(coalesce(p_adat->>'iskola_osztaly', ''));
  v_tanar text := btrim(coalesce(p_adat->>'tanar_nev', ''));
  v_email text := lower(btrim(coalesce(p_adat->>'email', '')));
  v_telefon text := btrim(coalesce(p_adat->>'telefon', ''));
  v_megj text := nullif(btrim(coalesce(p_adat->>'megjegyzes', '')), '');
  v_suli text := nullif(lower(btrim(coalesce(p_adat->>'suli', ''))), '');
  v_letszam integer;
  v_helyek text[];
  v_idopontok jsonb := '[]'::jsonb;
  v_ip text;
  v_ip_hash text;
  v_id uuid;
  v_sor json;
  v_n integer := 0;
begin
  -- Csalimezo: a robot kitolti, ember nem latja. Nem mentjuk, de "ok"-t mondunk.
  if btrim(coalesce(p_adat->>'weboldal', '')) <> '' then
    return json_build_object('statusz', 'ok');
  end if;

  -- Kotelezo mezok
  if char_length(v_iskola) not between 2 and 120
     or char_length(v_tanar) not between 2 and 80
     or char_length(v_email) > 160 or v_email !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
     or char_length(v_telefon) not between 6 and 30
     or char_length(regexp_replace(v_telefon, '[^0-9]', '', 'g')) < 6
     or (v_megj is not null and char_length(v_megj) > 1500) then
    return json_build_object('statusz', 'hibas_adat');
  end if;

  -- Helyek: 1-12 rovid szoveg (a hely neve, vagy "Még nem tudjuk – ajánljatok")
  select array_agg(btrim(x)) into v_helyek
  from json_array_elements_text(case when json_typeof(p_adat->'helyek') = 'array' then p_adat->'helyek' else '[]'::json end) x
  where char_length(btrim(x)) between 1 and 60;
  if v_helyek is null or cardinality(v_helyek) not between 1 and 12 then
    return json_build_object('statusz', 'hibas_adat');
  end if;

  -- Letszam (nem kotelezo)
  if coalesce(p_adat->>'letszam', '') <> '' then
    if p_adat->>'letszam' !~ '^[0-9]{1,3}$' then
      return json_build_object('statusz', 'hibas_adat');
    end if;
    v_letszam := (p_adat->>'letszam')::integer;
    if v_letszam not between 1 and 500 then
      return json_build_object('statusz', 'hibas_adat');
    end if;
  end if;

  -- Idopontok: az elso ketto kotelezo (datum ma vagy kesobb, 2 even belul),
  -- a harmadik nem; mindegyikhez szabad szoveg (pl. "délelőtt / 10:00")
  if json_typeof(p_adat->'idopontok') <> 'array' then
    return json_build_object('statusz', 'hibas_adat');
  end if;
  for v_sor in select * from json_array_elements(p_adat->'idopontok') limit 3 loop
    v_n := v_n + 1;
    if coalesce(v_sor->>'datum', '') = '' then
      if v_n <= 2 then
        return json_build_object('statusz', 'hibas_adat');
      end if;
      continue;
    end if;
    if v_sor->>'datum' !~ '^\d{4}-\d{2}-\d{2}$'
       or (v_sor->>'datum')::date < v_ma or (v_sor->>'datum')::date > v_ma + 730
       or char_length(coalesce(v_sor->>'ido', '')) > 40 then
      return json_build_object('statusz', 'hibas_adat');
    end if;
    v_idopontok := v_idopontok || jsonb_build_array(jsonb_build_object(
      'datum', v_sor->>'datum', 'ido', nullif(btrim(coalesce(v_sor->>'ido', '')), '')));
  end loop;
  if jsonb_array_length(v_idopontok) < 2 then
    return json_build_object('statusz', 'hibas_adat');
  end if;

  if v_suli is not null and v_suli !~ '^[a-z0-9-]{1,40}$' then
    v_suli := null;
  end if;

  -- Egyszeru korlat: IP (hash, a cim maga nincs tarolva), e-mail, osszesen
  v_ip := split_part(coalesce((current_setting('request.headers', true))::json->>'x-forwarded-for', ''), ',', 1);
  v_ip_hash := case when btrim(v_ip) = '' then null else encode(sha256(convert_to('sq-osztaly|' || btrim(v_ip), 'UTF8')), 'hex') end;
  if (v_ip_hash is not null and (select count(*) from public.osztalykeresek where ip_hash = v_ip_hash and created_at > now() - interval '10 minutes') >= 3)
     or (select count(*) from public.osztalykeresek where email = v_email and created_at > now() - interval '24 hours') >= 5
     or (select count(*) from public.osztalykeresek where created_at > now() - interval '1 hour') >= 40 then
    return json_build_object('statusz', 'tul_sok');
  end if;

  insert into public.osztalykeresek (iskola_osztaly, tanar_nev, email, telefon, helyek, letszam, idopontok, megjegyzes, suli, ip_hash)
  values (v_iskola, v_tanar, v_email, v_telefon, v_helyek, v_letszam, v_idopontok, v_megj, v_suli, v_ip_hash)
  returning id into v_id;

  return json_build_object('statusz', 'ok', 'id', v_id);
end;
$$;
revoke execute on function public.osztalykeres_bekuldes(json) from public;
grant execute on function public.osztalykeres_bekuldes(json) to anon, authenticated;

-- "2026-12-15 (délelőtt)" formaban a datumok, egy sorban
create or replace function public.osztalykeres_idopontok(p jsonb)
returns text
language sql
immutable
set search_path = public
as $$
  select coalesce(string_agg((x->>'datum') || coalesce(' (' || (x->>'ido') || ')', ''), ', '), '')
  from jsonb_array_elements(p) x
$$;

-- 3. A meg ki nem kuldott keresek az Apps Scriptnek (egyben jelolve)
create or replace function public.osztalykeres_kovetkezo(p_token text)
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
  with jelolt as (
    update public.osztalykeresek set email_kiment = now()
    where id in (
      select id from public.osztalykeresek
      where email_kiment is null and created_at > now() - interval '7 days'
      order by created_at
      limit 20
      for update skip locked
    )
    returning *
  )
  select coalesce(json_agg(json_build_object(
           'id', id,
           'beerkezett', to_char(created_at at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'),
           'iskola_osztaly', iskola_osztaly,
           'tanar_nev', tanar_nev,
           'email', email,
           'telefon', telefon,
           'helyek', helyek,
           'letszam', letszam,
           'idopontok', public.osztalykeres_idopontok(idopontok),
           'megjegyzes', megjegyzes,
           'suli', suli
         ) order by created_at), '[]'::json)
  into v_lista
  from jelolt;
  return json_build_object('lista', v_lista);
end;
$$;
revoke execute on function public.osztalykeres_kovetkezo(text) from public;
grant execute on function public.osztalykeres_kovetkezo(text) to anon;

-- 4. Sikertelen kuldes: a jeloles vissza
create or replace function public.osztalykeres_sikertelen(p_token text, p_id uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.emlekezteto_token_ervenyes(p_token) then
    return json_build_object('hiba', 'nincs_jogosultsag');
  end if;
  update public.osztalykeresek set email_kiment = null where id = p_id;
  return json_build_object('statusz', 'ok');
end;
$$;
revoke execute on function public.osztalykeres_sikertelen(text, uuid) from public;
grant execute on function public.osztalykeres_sikertelen(text, uuid) to anon;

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
        coalesce((select to_char(em.kuldve at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI')
                  from public.emlekeztetok em where em.igenyles_id = c.id and not em.teszt), '')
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

    -- Emlekeztetok: naponta (a teszt kuldesek nelkul) kiment, utana beváltva / felfedve
    'emlekeztetok', (
      select coalesce(json_agg(json_build_array(nap, kuldve, utana, round(100.0 * utana / nullif(kuldve, 0), 1)) order by sorrend, nap desc), '[]'::json)
      from (
        select 1 as sorrend, 'Összesen' as nap, count(*) as kuldve,
               count(*) filter (where cc.bevaltva > em.kuldve or cc.felfedve > em.kuldve) as utana
        from public.emlekeztetok em join public.claims cc on cc.id = em.igenyles_id
        where not em.teszt
        union all
        select 2, to_char((em.kuldve at time zone 'Europe/Budapest')::date, 'YYYY-MM-DD'), count(*),
               count(*) filter (where cc.bevaltva > em.kuldve or cc.felfedve > em.kuldve)
        from public.emlekeztetok em join public.claims cc on cc.id = em.igenyles_id
        where not em.teszt
        group by 2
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

create temp table e (n serial, eset text, vart text, kapott text) on commit drop;
create temp table tok on commit drop as select public.export_token_uj('emlekezteto') as t, public.export_token_uj('proba-sheet') as sheet;
select set_config('request.headers', '{"x-forwarded-for": "203.0.113.7"}', true);
create or replace function pg_temp.adat(email text, tobb json default '{}') returns json language sql as $f$
  select (jsonb_build_object(
    'iskola_osztaly', 'Proba Gimnázium, 10.B', 'tanar_nev', 'Proba Tanár', 'email', email, 'telefon', '+36 30 000 0000',
    'helyek', json_build_array('Pixity', 'Baltadobálás'), 'letszam', '28',
    'idopontok', json_build_array(json_build_object('datum', to_char(current_date + 20, 'YYYY-MM-DD'), 'ido', 'délelőtt'),
                                  json_build_object('datum', to_char(current_date + 25, 'YYYY-MM-DD'), 'ido', '')),
    'megjegyzes', 'proba', 'suli', 'teszt', 'weboldal', ''
  ) || tobb::jsonb)::json
$f$;
insert into e (eset, vart, kapott) select 'Ervenyes kuldes', 'ok', public.osztalykeres_bekuldes(pg_temp.adat('proba1@example.invalid'))->>'statusz';
insert into e (eset, vart, kapott) select 'Elmentve: suli, helyek, idopontok', 'teszt | Pixity,Baltadobálás | 2',
  (select suli || ' | ' || array_to_string(helyek, ',') || ' | ' || jsonb_array_length(idopontok) from public.osztalykeresek where email = 'proba1@example.invalid');
insert into e (eset, vart, kapott) select 'IP nem tarolva, csak hash', 'true',
  (select (ip_hash is not null and ip_hash !~ '203') ::text from public.osztalykeresek where email = 'proba1@example.invalid');
insert into e (eset, vart, kapott) select 'Csalimezo: ok, de nincs sor', 'ok 0',
  (public.osztalykeres_bekuldes(pg_temp.adat('csali@example.invalid', '{"weboldal": "http://spam"}'))->>'statusz') || ' ' ||
  (select count(*) from public.osztalykeresek where email = 'csali@example.invalid');
insert into e (eset, vart, kapott) select 'Hibas e-mail', 'hibas_adat', public.osztalykeres_bekuldes(pg_temp.adat('nem-email'))->>'statusz';
insert into e (eset, vart, kapott) select 'Nincs hely', 'hibas_adat', public.osztalykeres_bekuldes(pg_temp.adat('x@example.invalid', '{"helyek": []}'))->>'statusz';
insert into e (eset, vart, kapott) select 'Csak egy idopont', 'hibas_adat',
  public.osztalykeres_bekuldes(pg_temp.adat('x@example.invalid', json_build_object('idopontok', json_build_array(json_build_object('datum', to_char(current_date + 20, 'YYYY-MM-DD'))))))->>'statusz';
insert into e (eset, vart, kapott) select 'Multbeli datum', 'hibas_adat',
  public.osztalykeres_bekuldes(pg_temp.adat('x@example.invalid', json_build_object('idopontok', json_build_array(json_build_object('datum', '2020-01-01'), json_build_object('datum', to_char(current_date + 25, 'YYYY-MM-DD'))))))->>'statusz';
insert into e (eset, vart, kapott) select 'Ures tanar nev', 'hibas_adat', public.osztalykeres_bekuldes(pg_temp.adat('x@example.invalid', '{"tanar_nev": " "}'))->>'statusz';
-- IP korlat: ugyanarrol az IP-rol a 2. es 3. meg megy, a 4. mar nem
insert into e (eset, vart, kapott) select 'IP korlat (2., 3., 4.)', 'ok ok tul_sok',
  (public.osztalykeres_bekuldes(pg_temp.adat('proba2@example.invalid'))->>'statusz') || ' ' ||
  (public.osztalykeres_bekuldes(pg_temp.adat('proba3@example.invalid'))->>'statusz') || ' ' ||
  (public.osztalykeres_bekuldes(pg_temp.adat('proba4@example.invalid'))->>'statusz');
insert into e (eset, vart, kapott) select 'Anon nem olvashat a tablabol', 'false', has_table_privilege('anon', 'public.osztalykeresek', 'select')::text;
insert into e (eset, vart, kapott) select 'Rossz tokennel nincs lista', 'nincs_jogosultsag', public.osztalykeres_kovetkezo('rossz')->>'hiba';
insert into e (eset, vart, kapott) select 'A Sheet tokene itt nem jo', 'nincs_jogosultsag', public.osztalykeres_kovetkezo((select sheet from tok))->>'hiba';
create temp table k1 on commit drop as select public.osztalykeres_kovetkezo((select t from tok)) as j;
insert into e (eset, vart, kapott) select 'Szkript lista: 3 uj keres', '3',
  (select count(*) from k1, json_array_elements(j->'lista') x where x->>'email' like 'proba%@example.invalid')::text;
insert into e (eset, vart, kapott) select 'Lista tartalma', 'Proba Tanár | Pixity, Baltadobálás | délelőtt',
  (select (x->>'tanar_nev') || ' | ' || array_to_string(array(select json_array_elements_text(x->'helyek')), ', ') || ' | ' || case when x->>'idopontok' like '%(délelőtt)%' then 'délelőtt' else x->>'idopontok' end
   from k1, json_array_elements(j->'lista') x where x->>'email' = 'proba1@example.invalid');
insert into e (eset, vart, kapott) select 'Masodszor mar ures', '0',
  (select count(*) from json_array_elements(public.osztalykeres_kovetkezo((select t from tok))->'lista') x where x->>'email' like 'proba%@example.invalid')::text;
insert into e (eset, vart, kapott) select 'Sikertelen utan ujra jon', '1',
  (select count(*) from (select public.osztalykeres_sikertelen((select t from tok), (select id from public.osztalykeresek where email = 'proba1@example.invalid'))) s,
   json_array_elements(public.osztalykeres_kovetkezo((select t from tok))->'lista') x where x->>'email' = 'proba1@example.invalid')::text;
insert into e (eset, vart, kapott) select 'Sheet: Osztálykérések sorok', '3',
  (select count(*) from json_array_elements(public.sheet_export((select sheet from tok))->'osztalykeresek') r where r->>3 like 'proba%@example.invalid')::text;
insert into e (eset, vart, kapott) select 'Sheet: sor oszlopai', '11',
  (select json_array_length(public.sheet_export((select sheet from tok))->'osztalykeresek'->0))::text;

select json_agg(json_build_object('n', n, 'eset', eset, 'vart', vart, 'kapott', kapott, 'rendben', kapott = vart) order by n) as eredmeny,
       count(*) filter (where kapott is distinct from vart) as hibas
from e;

rollback;
