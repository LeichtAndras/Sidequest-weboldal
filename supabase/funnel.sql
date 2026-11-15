-- =====================================================================
-- Funnel, 1. fazis, A RESZ: csak hozzaadas. Futtasd a Supabase SQL
-- Editorban, egyben, a supabase/teszt.sql UTAN. Tobbszor is lefuttathato.
--
-- Nincs drop, delete, truncate, es meglevo fuggvenyt, oszlopot vagy adatot
-- sem ir at. (A korlatlan alap kedvezmeny a supabase/funnel-keret.sql.)
--
--   1. Marketing hozzajarulas: profiles.marketing_opt_in (+ idopont),
--      kulon, nem kotelezo. A profil_mentese() MELLE egy 4 parameteres
--      valtozat kerul (ugyanazzal a nevvel, alapertek nelkul): a 3
--      parameteres hivas (az elo oldal regi kodja) a regit hivja, valtozatlanul.
--      Visszavonas: marketing_beallitasa().
--   2. Funnel esemenyek, szemelyes adat nelkul (csak az esemeny neve es
--      ideje). A kliens csak a popup_shown es a registration_started
--      esemenyt kuldheti; a tobbit uj triggerek irjak a szerveren.
--   3. Admin: adminok e-mail szerint (a cimet a dashboardon kell felvenni,
--      nem ebbe a fajlba); funnel_osszesito() csak adminnak valaszol.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Marketing hozzajarulas (heti tippek e-mailben). Kulon, nem kotelezo,
--    alapbol nincs megadva. Az idopont az utolso valtozase (megadas vagy
--    visszavonas).
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists marketing_opt_in boolean not null default false;
alter table public.profiles add column if not exists marketing_opt_in_at timestamptz;

-- A regi, 3 parameteres valtozat MELLE (nem helyette): ugyanaz a nev, 4
-- parameter, alapertek nelkul. A hivas a parameterek szama szerint valaszt,
-- igy a 3 parameteres (elo oldal) a regit, a 4 parameteres (uj rendszer) ezt
-- hivja, es nincs ketertelmuseg.
create or replace function public.profil_mentese(
  p_keresztnev text,
  p_elmult_16 boolean,
  p_elfogadja boolean,
  p_marketing boolean
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nev text := btrim(coalesce(p_keresztnev, ''));
  v_marketing boolean := coalesce(p_marketing, false);
begin
  if auth.uid() is null then
    return json_build_object('statusz', 'nincs_belepve');
  end if;

  if not coalesce(p_elmult_16, false) or not coalesce(p_elfogadja, false) then
    return json_build_object('statusz', 'hianyzo_elfogadas');
  end if;

  if char_length(v_nev) < 1 or char_length(v_nev) > 40 then
    return json_build_object('statusz', 'rossz_nev');
  end if;

  -- Meglevo profilnal csak a nev valtozik; a hozzajarulas kulon allithato
  insert into public.profiles (id, first_name, age_16_confirmed_at, privacy_accepted_at, marketing_opt_in, marketing_opt_in_at)
  values (auth.uid(), v_nev, now(), now(), v_marketing, case when v_marketing then now() end)
  on conflict (id) do update
    set first_name = excluded.first_name;

  return json_build_object('statusz', 'ok');
end;
$$;

revoke execute on function public.profil_mentese(text, boolean, boolean, boolean) from public, anon;
grant execute on function public.profil_mentese(text, boolean, boolean, boolean) to authenticated;

-- Megadas vagy visszavonas a Fiokom oldalon
create or replace function public.marketing_beallitasa(p_be boolean)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return json_build_object('statusz', 'nincs_belepve');
  end if;

  update public.profiles
  set marketing_opt_in = coalesce(p_be, false), marketing_opt_in_at = now()
  where id = auth.uid() and marketing_opt_in is distinct from coalesce(p_be, false);

  return json_build_object('statusz', 'ok');
end;
$$;

revoke execute on function public.marketing_beallitasa(boolean) from public, anon;
grant execute on function public.marketing_beallitasa(boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Funnel esemenyek: csak esemeny es ido, user nelkul
-- ---------------------------------------------------------------------
create table if not exists public.funnel_esemenyek (
  id bigint generated always as identity primary key,
  esemeny text not null check (esemeny in (
    'popup_shown', 'registration_started', 'registration_completed', 'gift_chosen', 'first_redemption'
  )),
  ido timestamptz not null default now()
);

create index if not exists funnel_esemenyek_ido on public.funnel_esemenyek (ido);

alter table public.funnel_esemenyek enable row level security;
revoke all on public.funnel_esemenyek from anon, authenticated;

-- A kliens csak a ket elso lepest kuldheti (kijelentkezve tortennek)
create or replace function public.esemeny_rogzitese(p_esemeny text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_esemeny in ('popup_shown', 'registration_started') then
    insert into public.funnel_esemenyek (esemeny) values (p_esemeny);
  end if;
end;
$$;

revoke execute on function public.esemeny_rogzitese(text) from public;
grant execute on function public.esemeny_rogzitese(text) to anon, authenticated;

-- Regisztracio kesz: a profil letrejott (profil_mentese)
create or replace function public.funnel_profil()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.funnel_esemenyek (esemeny) values ('registration_completed');
  return new;
end;
$$;

create or replace trigger profiles_funnel
  after insert on public.profiles
  for each row execute function public.funnel_profil();

-- Ajandek valasztas (welcome igenyles) es az elso beváltás (a user elso
-- olyan igenylese, amelynek van beváltási ideje; online kodnal a kod
-- kiadasa a beváltás)
create or replace function public.funnel_igenyles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' and new.tipus = 'welcome' then
    insert into public.funnel_esemenyek (esemeny) values ('gift_chosen');
  end if;

  if new.bevaltva is not null and new.user_id is not null
     and (tg_op = 'INSERT' or old.bevaltva is null)
     and not exists (
       select 1 from public.claims c
       where c.user_id = new.user_id and c.bevaltva is not null and c.id <> new.id
     ) then
    insert into public.funnel_esemenyek (esemeny) values ('first_redemption');
  end if;

  return new;
end;
$$;

create or replace trigger claims_funnel
  after insert or update of bevaltva on public.claims
  for each row execute function public.funnel_igenyles();

revoke execute on function public.funnel_profil() from public, anon, authenticated;
revoke execute on function public.funnel_igenyles() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Admin: e-mail lista, es az osszesito csak nekik
-- ---------------------------------------------------------------------
create table if not exists public.adminok (
  email text primary key check (email = lower(btrim(email)))
);

alter table public.adminok enable row level security;
revoke all on public.adminok from anon, authenticated;

create or replace function public.admin_e()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.adminok a
    join auth.users u on lower(u.email) = a.email
    where u.id = auth.uid()
  )
$$;

revoke execute on function public.admin_e() from public, anon;
grant execute on function public.admin_e() to authenticated;

-- Lepesenkenti darabszam egy hetre (hetfotol, budapesti ido) vagy
-- osszesen (p_het null), es a hetek listaja a szurohoz
create or replace function public.funnel_osszesito(p_het date default null)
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
    'lepesek', (
      select json_object_agg(e.esemeny, coalesce(d.db, 0))
      from unnest(array['popup_shown', 'registration_started', 'registration_completed', 'gift_chosen', 'first_redemption']) as e(esemeny)
      left join (
        select esemeny, count(*)::integer as db
        from public.funnel_esemenyek
        where p_het is null
           or date_trunc('week', ido at time zone 'Europe/Budapest')::date = p_het
        group by esemeny
      ) d on d.esemeny = e.esemeny
    ),
    'hetek', coalesce((
      select json_agg(h order by h desc)
      from (
        select distinct date_trunc('week', ido at time zone 'Europe/Budapest')::date as h
        from public.funnel_esemenyek
      ) x
    ), '[]'::json)
  );
end;
$$;

revoke execute on function public.funnel_osszesito(date) from public, anon;
grant execute on function public.funnel_osszesito(date) to authenticated;

-- A PostgREST frissitse a fuggvenylistat (uj parameter, uj fuggvenyek)
notify pgrst, 'reload schema';
