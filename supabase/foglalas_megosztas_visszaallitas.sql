-- =====================================================================
-- VISSZAALLITAS (csak vesz eseten, ha az eles oldal a felhasznaloknak elromlik):
-- supabase/foglalas_megosztas.sql es supabase/padel_szoveg.sql visszavonasa,
-- 2026-12-08. NEM FUTOTT, csak keszenletben.
--
--   1. esemeny_rogzitese: vissza a regi, egy parameteres valtozat. Az uj kliens
--      (p_ajanlat-tal) ezutan 404-et kap, a popup_shown csendben elmarad; az
--      oldal mukodik. A funnel_esemenyek.ajanlat_id oszlop MARAD (adatvesztes
--      nelkul; a regi fuggveny nem irja).
--   2. kattintasok: a gomb-ellenorzes vissza (masolas, foglalas) NOT VALID-dal,
--      hogy a mar beirt 'megosztas' sorok megmaradjanak; kattintas_naplo vissza.
--      Az uj kliens megosztas-naplozasa ezutan "ervenytelen", csendben elmarad.
--   3. Padel (offer 31): a 2026-12-07-i szovegek vissza (a "25%"-os is!).
--   A sheet_export marad (a 21. "Megosztás" sor ettol 0 lesz, nem hiba).
-- =====================================================================
begin;

-- 1. Regi esemeny rogzites
drop function if exists public.esemeny_rogzitese(text, bigint);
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

-- 2. Regi gomb-ellenorzes es kattintasnaplo
alter table public.kattintasok drop constraint if exists kattintasok_gomb_check;
alter table public.kattintasok
  add constraint kattintasok_gomb_check check (gomb in ('masolas', 'foglalas')) not valid;

create or replace function public.kattintas_naplo(p_partner text, p_gomb text)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_gomb not in ('masolas', 'foglalas') then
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

-- 3. Padel szovegek vissza (2026-12-07-i allapot, nem toro szokozokkel)
update public.offers
set szoveg = '3 000 Ft kedvezmény a pályafoglalásból',
    feltetel = '3 000 Ft kedvezmény a pályafoglalásból: a 60 perces játékra ez 25%, a 90 és 120 percesre is 3 000 Ft jár.
Hétköznap 7:00–17:00, hétvégén egész nap, január 17-ig.
Foglalásonként egy kód. A kód az igényléstől 7 napig érvényes.',
    foglalas = jsonb_set(foglalas, '{lepes}', to_jsonb('60 perces játékra 25% (3 000 Ft), 90 és 120 percesre is 3 000 Ft. Foglalásnál a Playtomicon illeszd be a kódot.'::text))
where id = 31 and partner_slug = 'padel-king-savoya';

commit;

-- Ellenorzes (csak olvas)
select json_build_object(
  'esemeny_valtozatok', (select json_agg(pg_get_function_identity_arguments(oid)) from pg_proc
                         where proname = 'esemeny_rogzitese' and pronamespace = 'public'::regnamespace),
  'gomb_ellenorzes', (select pg_get_constraintdef(oid) from pg_constraint
                      where conrelid = 'public.kattintasok'::regclass and conname = 'kattintasok_gomb_check'),
  'padel_szoveg', (select szoveg from public.offers where id = 31),
  'padel_lepes', (select foglalas->>'lepes' from public.offers where id = 31)
) as visszaallitas;
