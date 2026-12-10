-- =====================================================================
-- Esemenyek es elojelentkezes (altalanos, a kovetkezo esemenyhez is),
-- 2026-12-10. ELESBEN 2026-12-11 (a rollbackes proba utan). Elotte rollbackes proba
-- (supabase/esemenyek_proba.sql), eles csak OK utan. Utana a
-- supabase/sheet_export.sql (Web – Esemény jelentkezők ful, Osszesito 30. sor).
-- Elso esemeny: SideQuest Outfit Battle, 2026-12-19 11:00-18:00.
--
--   1. esemenyek: slug, nev, kezdes, vege, helyszin, cim, a "Már X-en
--      jelentkeztek" kuszobe (alapbol 30). A kuszob push nelkul atirhato:
--        update public.esemenyek set szamlalo_kuszob = 50 where slug = 'outfitverseny';
--   2. esemeny_jelentkezesek: esemeny, felhasznalo, ideje, lemondva, UTM es
--      hivatkozo. Fiokonkent es esemenyenkent egy sor; lemondas utan ujra
--      jelentkezhet (ugyanaz a sor, az elso forras marad).
--   3. esemeny_allapot(slug): barki (kijelentkezve is): az esemeny adatai, a
--      szerver ideje, a szamlalo (csak a kuszob felett), es belepve a sajat
--      jelentkezes.
--   4. esemeny_jelentkezes(slug, forras) / esemeny_lemondas(slug): belepve,
--      kitoltott profillal (16+ es adatkezeles elfogadva). Jelentkezni a
--      vegeig lehet (az esemeny alatt is).
--   5. esemeny_jelentkezok(slug): csak adminnak, a belepteto listahoz
--      (keresztnev, e-mail, ido, forras, lemondva).
-- A szamlalo es a Sheet a tesztelo fiokokat nem szamolja.
-- Tobbszor is lefuttathato.
-- =====================================================================

-- 1. Esemenyek
create table if not exists public.esemenyek (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,40}$'),
  nev text not null check (char_length(btrim(nev)) between 1 and 120),
  kezdes timestamptz not null,
  vege timestamptz not null,
  helyszin text,
  cim text,
  szamlalo_kuszob integer not null default 30 check (szamlalo_kuszob >= 0),
  letrehozva timestamptz not null default now(),
  check (vege > kezdes)
);
alter table public.esemenyek enable row level security;
revoke all on public.esemenyek from anon, authenticated;

-- Az elso esemeny (meglevo sort nem ir felul, igy a kezzel atirt kuszob marad)
insert into public.esemenyek (slug, nev, kezdes, vege, helyszin, cim)
values ('outfitverseny', 'SideQuest Outfit Battle',
        timestamptz '2026-12-19 11:00:00 Europe/Budapest',
        timestamptz '2026-12-19 18:00:00 Europe/Budapest',
        'Budapest Vintage Store', '1053 Budapest, Kossuth Lajos utca 15.')
on conflict (slug) do nothing;

-- 2. Jelentkezesek
create table if not exists public.esemeny_jelentkezesek (
  id bigint generated always as identity primary key,
  esemeny_slug text not null references public.esemenyek (slug) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  letrehozva timestamptz not null default now(),
  lemondva timestamptz,
  -- Lemondas utani ujrajelentkezes ideje (a letrehozva az elso jelentkezes)
  ujra timestamptz,
  utm_source text check (char_length(utm_source) <= 200),
  utm_medium text check (char_length(utm_medium) <= 200),
  utm_campaign text check (char_length(utm_campaign) <= 200),
  utm_content text check (char_length(utm_content) <= 200),
  utm_term text check (char_length(utm_term) <= 200),
  -- A hivatkozo oldal (csak domain es utvonal, lekerdezes nelkul)
  hivatkozo text check (char_length(hivatkozo) <= 300),
  unique (esemeny_slug, user_id)
);
create index if not exists esemeny_jelentkezesek_esemeny on public.esemeny_jelentkezesek (esemeny_slug, letrehozva);
alter table public.esemeny_jelentkezesek enable row level security;
revoke all on public.esemeny_jelentkezesek from anon, authenticated;

-- Aktiv (nem lemondott) jelentkezesek szama, tesztelo fiokok nelkul
create or replace function public.esemeny_jelentkezok_szama(p_slug text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer
  from public.esemeny_jelentkezesek j
  join public.profiles p on p.id = j.user_id
  where j.esemeny_slug = p_slug and j.lemondva is null and not p.tesztelo
$$;
revoke execute on function public.esemeny_jelentkezok_szama(text) from public, anon, authenticated;

-- 3. Allapot (barki)
create or replace function public.esemeny_allapot(p_slug text)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_e public.esemenyek%rowtype;
  v_db integer;
  v_sajat public.esemeny_jelentkezesek%rowtype;
begin
  select * into v_e from public.esemenyek where slug = p_slug;
  if not found then
    return json_build_object('statusz', 'nincs_esemeny');
  end if;
  v_db := public.esemeny_jelentkezok_szama(p_slug);
  if auth.uid() is not null then
    select * into v_sajat from public.esemeny_jelentkezesek where esemeny_slug = p_slug and user_id = auth.uid();
  end if;
  return json_build_object(
    'statusz', 'ok',
    'most', now(),
    'slug', v_e.slug,
    'nev', v_e.nev,
    'kezdes', v_e.kezdes,
    'vege', v_e.vege,
    -- A szamlalo csak a kuszob felett latszik
    'db', case when v_db >= v_e.szamlalo_kuszob then v_db end,
    'jelentkezett', v_sajat.id is not null and v_sajat.lemondva is null
  );
end;
$$;
revoke execute on function public.esemeny_allapot(text) from public;
grant execute on function public.esemeny_allapot(text) to anon, authenticated;

-- 4. Jelentkezes es lemondas (belepve, kitoltott profillal)
create or replace function public.esemeny_jelentkezes(p_slug text, p_forras json default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_e public.esemenyek%rowtype;
  v_j public.esemeny_jelentkezesek%rowtype;
  v_hiv text;
  -- Csak rovid, sima szoveg (UTM ertek)
  v_utm text[] := array['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
begin
  if v_uid is null then
    return json_build_object('statusz', 'nincs_belepve');
  end if;
  if not exists (select 1 from public.profiles where id = v_uid
                 and age_16_confirmed_at is not null and privacy_accepted_at is not null) then
    return json_build_object('statusz', 'nincs_profil');
  end if;
  select * into v_e from public.esemenyek where slug = p_slug;
  if not found then
    return json_build_object('statusz', 'nincs_esemeny');
  end if;
  if now() >= v_e.vege then
    return json_build_object('statusz', 'lezarult');
  end if;

  -- A hivatkozo: csak domain es utvonal (lekerdezes es kettoskereszt nelkul)
  v_hiv := nullif(left(split_part(split_part(coalesce(p_forras->>'hivatkozo', ''), '?', 1), '#', 1), 300), '');

  insert into public.esemeny_jelentkezesek
    (esemeny_slug, user_id, utm_source, utm_medium, utm_campaign, utm_content, utm_term, hivatkozo)
  values (
    p_slug, v_uid,
    nullif(left(btrim(p_forras->>'utm_source'), 200), ''),
    nullif(left(btrim(p_forras->>'utm_medium'), 200), ''),
    nullif(left(btrim(p_forras->>'utm_campaign'), 200), ''),
    nullif(left(btrim(p_forras->>'utm_content'), 200), ''),
    nullif(left(btrim(p_forras->>'utm_term'), 200), ''),
    v_hiv
  )
  on conflict (esemeny_slug, user_id) do update
    -- Lemondott: ujra aktiv. Az elso forras marad; ha akkor nem volt, most kitoltjuk.
    set lemondva = null,
        ujra = case when public.esemeny_jelentkezesek.lemondva is not null then now() else public.esemeny_jelentkezesek.ujra end,
        utm_source = coalesce(public.esemeny_jelentkezesek.utm_source, excluded.utm_source),
        utm_medium = coalesce(public.esemeny_jelentkezesek.utm_medium, excluded.utm_medium),
        utm_campaign = coalesce(public.esemeny_jelentkezesek.utm_campaign, excluded.utm_campaign),
        utm_content = coalesce(public.esemeny_jelentkezesek.utm_content, excluded.utm_content),
        utm_term = coalesce(public.esemeny_jelentkezesek.utm_term, excluded.utm_term),
        hivatkozo = coalesce(public.esemeny_jelentkezesek.hivatkozo, excluded.hivatkozo)
  returning * into v_j;

  return json_build_object('statusz', 'ok', 'jelentkezett', true,
    'db', case when public.esemeny_jelentkezok_szama(p_slug) >= v_e.szamlalo_kuszob then public.esemeny_jelentkezok_szama(p_slug) end);
end;
$$;
revoke execute on function public.esemeny_jelentkezes(text, json) from public, anon;
grant execute on function public.esemeny_jelentkezes(text, json) to authenticated;

create or replace function public.esemeny_lemondas(p_slug text)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return json_build_object('statusz', 'nincs_belepve');
  end if;
  update public.esemeny_jelentkezesek set lemondva = now()
  where esemeny_slug = p_slug and user_id = auth.uid() and lemondva is null;
  return json_build_object('statusz', 'ok', 'jelentkezett', false);
end;
$$;
revoke execute on function public.esemeny_lemondas(text) from public, anon;
grant execute on function public.esemeny_lemondas(text) to authenticated;

-- 5. Admin: a jelentkezok listaja (belepteto lista, CSV)
create or replace function public.esemeny_jelentkezok(p_slug text)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.admin_e() then
    return json_build_object('statusz', 'nem_admin');
  end if;
  return json_build_object(
    'statusz', 'ok',
    'esemeny', (select json_build_object('slug', slug, 'nev', nev, 'kezdes', kezdes, 'vege', vege,
                  'szamlalo_kuszob', szamlalo_kuszob) from public.esemenyek where slug = p_slug),
    'aktiv', public.esemeny_jelentkezok_szama(p_slug),
    'lista', coalesce((
      select json_agg(json_build_object(
               'keresztnev', p.first_name,
               'email', u.email,
               'letrehozva', j.letrehozva,
               'ujra', j.ujra,
               'lemondva', j.lemondva,
               'tesztelo', p.tesztelo,
               'utm_source', j.utm_source,
               'utm_medium', j.utm_medium,
               'utm_campaign', j.utm_campaign,
               'utm_content', j.utm_content,
               'utm_term', j.utm_term,
               'hivatkozo', j.hivatkozo
             ) order by (j.lemondva is not null), lower(coalesce(p.first_name, '')), j.letrehozva)
      from public.esemeny_jelentkezesek j
      join public.profiles p on p.id = j.user_id
      join auth.users u on u.id = j.user_id
      where j.esemeny_slug = p_slug
    ), '[]'::json)
  );
end;
$$;
revoke execute on function public.esemeny_jelentkezok(text) from public, anon;
grant execute on function public.esemeny_jelentkezok(text) to authenticated;

notify pgrst, 'reload schema';

-- Ellenorzes (csak olvas)
select json_build_object(
  'esemeny', (select json_build_object('nev', nev, 'kezdes', to_char(kezdes at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'),
                'vege', to_char(vege at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'), 'kuszob', szamlalo_kuszob)
              from public.esemenyek where slug = 'outfitverseny'),
  'anon_olvas', json_build_array(has_table_privilege('anon', 'public.esemenyek', 'select'),
                                 has_table_privilege('anon', 'public.esemeny_jelentkezesek', 'select')),
  'allapot_kijelentkezve', public.esemeny_allapot('outfitverseny')
) as esemenyek;
