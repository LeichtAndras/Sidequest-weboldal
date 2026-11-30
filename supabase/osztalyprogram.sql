-- =====================================================================
-- Osztalyprogram-keresek (/osztalyprogram/), 2026-11-30. MEG NEM FUTOTT:
-- elotte rollbackes proba (supabase/osztalyprogram_proba.sql), eles csak OK utan.
-- Utana a supabase/sheet_export.sql (uj ful: Osztálykérések).
--
--   1. osztalykeresek: a tanarok keresei. RLS, kivulrol nem olvashato, nem
--      irhato; csak a 2. fuggvenyen at kerul bele sor.
--   2. osztalykeres_bekuldes(adat): belepes nelkul (anon) hivhato. Szerveroldali
--      ellenorzes (kotelezo mezok, e-mail, hossz, idopontok, helyek), csalimezo
--      ("weboldal": ha ki van toltve, nem ment, de ok-t mond), egyszeru korlat:
--      IP-nkent 10 percenkent 3, e-mail cimenkent naponta 5, osszesen orankent 40.
--   3. osztalykeres_kovetkezo(token): az Apps Script (sidequestbp@gmail.com)
--      percenkent elkeri a meg ki nem kuldott kereseket (egyben jelol), es
--      elkuldi a ket e-mailt (Andrisnak es a tanarnak).
--   4. osztalykeres_sikertelen(token, id): sikertelen kuldesnel a jeloles vissza.
--   A token ugyanaz, mint az emlekeztetoe (export_tokenek, nev = 'emlekezteto'):
--   ugyanaz a szkript, ugyanaz a fiok.
-- Tobbszor is lefuttathato.
-- =====================================================================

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

-- 5. Ellenorzes (csak olvas)
select json_build_object(
  'tabla', to_regclass('public.osztalykeresek') is not null,
  'anon_olvashat', has_table_privilege('anon', 'public.osztalykeresek', 'select'),
  'anon_bekuldhet', has_function_privilege('anon', 'public.osztalykeres_bekuldes(json)', 'execute'),
  'token_nelkul', public.osztalykeres_kovetkezo('rossz-token'),
  'keresek', (select count(*) from public.osztalykeresek)
) as osztalyprogram;
