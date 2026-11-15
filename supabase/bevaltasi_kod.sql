-- =====================================================================
-- Bevaltasi kod partner elotaggal (pl. "SB-047") es havi lista adminnak.
-- Futtasd a Supabase SQL Editorban, egyben. Tobbszor is lefuttathato.
--
-- CSAK HOZZAADAS: uj oszlop, uj tabla, uj fuggvenyek, uj trigger. Meglevo
-- fuggvenyt, oszlopot vagy adatot nem ir at; drop, delete, truncate nincs.
--
--   1. partners.code_prefix: 2-3 nagybetu, egyedi. Amig ures, a hely a
--      regi, veletlen 4 betus kodot kapja. (A kitoltes kulon fajl:
--      supabase/bevaltasi_kod_prefixek.sql, jovahagyas utan.)
--   2. bevaltas_szamlalo: partnerenkenti futo sorszam. A szamot a szerver
--      adja a beváltás pillanataban, a szamlalo sorat zarolva (insert ...
--      on conflict do update), igy egyideju beváltásnal sem lesz duplikalt.
--   3. Uj trigger a claims tablan: amikor egy helyszini igenyles beváltott
--      lesz (alap: rogton; welcome es drop: a pultnal), a rovid_kod helyere
--      "ELOTAG-SZAM" kerul (3 jegy, nullaval toltve, 999 felett 4 jegy). Az
--      online kodos igenylesek (kod nem ures) es a regi beváltások maradnak.
--      A beváltó fuggvenyek a sort "returning *"-gal olvassak vissza, igy a
--      kepernyo valtozatlan fuggvenyekkel is az uj kodot kapja.
--   4. admin_bevaltasok(partner, honap): adminnak a hely havi beváltásai
--      (kod, datum, ido, kedvezmeny, keresztnev), a CSV exporthoz.
-- =====================================================================

alter table public.partners add column if not exists code_prefix text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'partners_code_prefix_forma') then
    alter table public.partners
      add constraint partners_code_prefix_forma check (code_prefix is null or code_prefix ~ '^[A-Z]{2,3}$');
  end if;
end $$;

create unique index if not exists partners_code_prefix_egyedi
  on public.partners (code_prefix) where code_prefix is not null;

create table if not exists public.bevaltas_szamlalo (
  partner_slug text primary key references public.partners (slug),
  utolso integer not null default 0 check (utolso >= 0)
);

alter table public.bevaltas_szamlalo enable row level security;
revoke all on public.bevaltas_szamlalo from anon, authenticated;

create or replace function public.bevaltasi_kod()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_elotag text;
  v_szam integer;
begin
  -- Csak amikor most lesz beváltott, es csak helyszinen (online kodnal a kod a beváltás)
  if new.bevaltva is null or new.kod is not null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.bevaltva is not null then
    return new;
  end if;

  select code_prefix into v_elotag from public.partners where slug = new.partner_slug;
  if v_elotag is null then
    return new;
  end if;

  -- A szamlalo sora zarolva: egyszerre egy beváltás kap szamot ennel a helynel
  insert into public.bevaltas_szamlalo (partner_slug, utolso)
  values (new.partner_slug, 1)
  on conflict (partner_slug) do update set utolso = public.bevaltas_szamlalo.utolso + 1
  returning utolso into v_szam;

  new.rovid_kod := v_elotag || '-' || case when v_szam < 1000 then lpad(v_szam::text, 3, '0') else v_szam::text end;
  return new;
end;
$$;

create or replace trigger claims_bevaltasi_kod
  before insert or update of bevaltva on public.claims
  for each row execute function public.bevaltasi_kod();

revoke execute on function public.bevaltasi_kod() from public, anon, authenticated;

-- Admin: egy hely egy havi beváltásai (budapesti ido szerint)
create or replace function public.admin_bevaltasok(p_partner text, p_honap date)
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
    'sorok', coalesce((
      select json_agg(
        json_build_object(
          'kod', coalesce(c.kod, c.rovid_kod),
          'datum', to_char(c.bevaltva at time zone 'Europe/Budapest', 'YYYY-MM-DD'),
          'ido', to_char(c.bevaltva at time zone 'Europe/Budapest', 'HH24:MI'),
          'szoveg', c.szoveg,
          'tipus', c.tipus,
          'keresztnev', p.first_name
        )
        order by c.bevaltva
      )
      from public.claims c
      left join public.profiles p on p.id = c.user_id
      where c.partner_slug = p_partner
        and c.bevaltva is not null
        and date_trunc('month', c.bevaltva at time zone 'Europe/Budapest')::date = date_trunc('month', p_honap)::date
    ), '[]'::json)
  );
end;
$$;

revoke execute on function public.admin_bevaltasok(text, date) from public, anon;
grant execute on function public.admin_bevaltasok(text, date) to authenticated;

notify pgrst, 'reload schema';
