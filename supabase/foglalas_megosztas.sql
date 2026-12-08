-- =====================================================================
-- Popup ajanlat naplo + megosztas kattintas, 2026-12-07. ELES 2026-12-08 (korabban: MEG NEM FUTOTT).
-- Elotte rollbackes proba (supabase/foglalas_megosztas_proba.sql), eles csak
-- OK utan. Utana a supabase/sheet_export.sql (Osszesito 21. sor: Megosztás).
-- A KLIENS (uj popup, "Küldd el a haverodnak") CSAK EZ UTAN mehet ki: az uj
-- kliens a p_ajanlat parametert is kuldi, es a 'megosztas' gombot.
--
--   1. funnel_esemenyek.ajanlat_id: melyik ajanlatot mutatta a popup
--      (offers.id). Szemelyes adat nincs (se user, se IP, se eszkoz).
--   2. esemeny_rogzitese(p_esemeny, p_ajanlat default null): a regi egy
--      parameteres valtozat helyett (kulonben ket valtozat lenne, es a
--      PostgREST nem tudna valasztani). A regi kliens (csak p_esemeny) is
--      mukodik vele. Az ajanlat csak a popup_shown-nal, es csak letezo
--      ajanlatra kerul be (kulonben null).
--   3. kattintasok: uj gomb 'megosztas' (sikeres megosztas a foglalasi
--      blokkbol). Tovabbra is csak partner, gomb, ido.
-- Tobbszor is lefuttathato.
-- =====================================================================

-- 1. Melyik ajanlatot mutatta a popup
alter table public.funnel_esemenyek
  add column if not exists ajanlat_id bigint references public.offers (id) on delete set null;

-- 2. Esemeny rogzitese az ajanlattal (a regi egy parameteres valtozat helyett)
drop function if exists public.esemeny_rogzitese(text);

create or replace function public.esemeny_rogzitese(p_esemeny text, p_ajanlat bigint default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_esemeny in ('popup_shown', 'registration_started') then
    insert into public.funnel_esemenyek (esemeny, ajanlat_id)
    values (
      p_esemeny,
      case when p_esemeny = 'popup_shown' then (select o.id from public.offers o where o.id = p_ajanlat) end
    );
  end if;
end;
$$;
revoke execute on function public.esemeny_rogzitese(text, bigint) from public;
grant execute on function public.esemeny_rogzitese(text, bigint) to anon, authenticated;

-- 3. Megosztas gomb a kattintasnaploban
do $$
declare
  v_nev text;
begin
  -- A regi gomb-ellenorzes (masolas, foglalas) csereje
  for v_nev in
    select conname from pg_constraint
    where conrelid = 'public.kattintasok'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%gomb%'
  loop
    execute format('alter table public.kattintasok drop constraint %I', v_nev);
  end loop;
  alter table public.kattintasok
    add constraint kattintasok_gomb_check check (gomb in ('masolas', 'foglalas', 'megosztas'));
end;
$$;

create or replace function public.kattintas_naplo(p_partner text, p_gomb text)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_gomb not in ('masolas', 'foglalas', 'megosztas') then
    return json_build_object('statusz', 'ervenytelen');
  end if;
  if not exists (select 1 from public.partners where slug = p_partner and active) then
    return json_build_object('statusz', 'ervenytelen');
  end if;
  insert into public.kattintasok (partner_slug, gomb) values (p_partner, p_gomb);
  return json_build_object('statusz', 'ok');
end;
$$;
revoke execute on function public.kattintas_naplo(text, text) from public;
grant execute on function public.kattintas_naplo(text, text) to anon, authenticated;

-- 4. Ellenorzes (csak olvas)
select json_build_object(
  'ajanlat_oszlop', exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'funnel_esemenyek' and column_name = 'ajanlat_id'),
  'esemeny_valtozatok', (select count(*) from pg_proc where proname = 'esemeny_rogzitese' and pronamespace = 'public'::regnamespace),
  'anon_olvas_funnel', has_table_privilege('anon', 'public.funnel_esemenyek', 'select'),
  'anon_olvas_katt', has_table_privilege('anon', 'public.kattintasok', 'select'),
  'gomb_ellenorzes', (select pg_get_constraintdef(oid) from pg_constraint
                      where conrelid = 'public.kattintasok'::regclass and conname = 'kattintasok_gomb_check')
) as foglalas_megosztas;
