-- =====================================================================
-- Teszt foglalasok es teszt beváltások torlese az elesites elott
-- (2026-11-27). MEG NEM FUTOTT: a user OK-ja utan, elotte rollbackes
-- probaval. A 0. resz csak olvas; az 1. resz egy tranzakcio.
--
-- Miert teszt minden, ami torlodik: az elo oldal (main) egyetlen Supabase
-- hivast sem tesz (2026-11-27-en 22 oldalon ellenorizve), igy az eddigi
-- igenylesek mind a fejlesztoi szerverrol / tesztelok elonezeterol jottek.
--
--   a) a tesztelok (profiles.tesztelo) igenylesei es beváltásai
--   b) a mar torolt teszt fiokok igenylesei (user_id ures, nem anonim)
--   c) az anonim (belepes nelkuli) teszt beváltások
--   d) a tesztelokhoz rendelt kodbank kodok visszaallitasa
--   e) a beváltási sorszamok (SB-047 stb.) ujrainditasa, ha nem marad igenyles
--   f) a teszt kattintasok es a teszt funnel esemenyek
-- Ha a 0. resz "nem_teszt_user" szama nem 0, azok NEM torlodnek (valodi
-- felhasznalo igenylesei lehetnek); ilyenkor elotte nezzuk meg oket.
-- A tesztelo fiokok es profilok megmaradnak.
-- =====================================================================

-- 0. Elonezet (csak olvas)
select json_build_object(
  'a_tesztelo', (select count(*) from public.claims c join public.profiles p on p.id = c.user_id where p.tesztelo),
  'b_torolt_fiok', (select count(*) from public.claims where user_id is null and not anonim),
  'c_anonim', (select count(*) from public.claims where anonim),
  'nem_teszt_user', (select count(*) from public.claims c join public.profiles p on p.id = c.user_id where not p.tesztelo)
    + (select count(*) from public.claims c where c.user_id is not null and not exists (select 1 from public.profiles p where p.id = c.user_id)),
  'd_kodbank_tesztelonel', (select count(*) from public.code_pool k join public.profiles p on p.id = k.assigned_to where p.tesztelo),
  'f_kattintas', (select count(*) from public.kattintasok),
  'f_funnel', (select count(*) from public.funnel_esemenyek),
  'tipusonkent', (select json_agg(json_build_object('hely', partner_slug, 'tipus', tipus, 'db', db)) from (
    select partner_slug, tipus, count(*) as db from public.claims group by 1, 2 order by 1, 2) t)
) as elonezet;

-- 1. Torles
-- a) tesztelok
delete from public.claims c using public.profiles p where p.id = c.user_id and p.tesztelo;
-- b) torolt teszt fiokok
delete from public.claims where user_id is null and not anonim;
-- c) anonim teszt beváltások
delete from public.claims where anonim;
-- d) a tesztelokhoz rendelt kodbank kodok vissza a kodbankba
update public.code_pool k set assigned_to = null, assigned_at = null
from public.profiles p where p.id = k.assigned_to and p.tesztelo;
-- e) sorszamok ujrainditasa, ha mar nincs igenyles (kulonben a futo szamok maradnak)
do $$
begin
  if not exists (select 1 from public.claims) then
    delete from public.bevaltas_szamlalo;
  end if;
end $$;
-- f) teszt kattintasok es funnel esemenyek (az elo oldal meg egyiket sem kuldte)
delete from public.kattintasok;
delete from public.funnel_esemenyek;

-- 2. Ellenorzes (csak olvas): a Pixity 40% szabad = 4, a Baltadobálás 50% szabad = 10
select json_build_object(
  'maradt_igenyles', (select count(*) from public.claims),
  'ajandekok', (select json_agg(json_build_object('hely', partner_slug, 'szabad', public.ajanlat_szabad(id))) from public.offers where tipus = 'welcome' and aktiv)
) as utana;
