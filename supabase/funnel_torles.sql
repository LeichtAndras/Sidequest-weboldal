-- =====================================================================
-- Funnel ujrainditas (2026-11-28): a funnel_esemenyek tabla urites.
-- LEFUTOTT 2026-11-28 (a 9052951 deploy utan, rollbackes probaval elotte):
-- 266 sor torolve (popup 224, elkezdte 17, kesz 16, ajandek 9); a profiles (15)
-- es a claims (12) valtozatlan.
--
-- Csak a funnel_esemenyek tablat torli (nev es user nelkuli esemenyek).
-- A profiles es a claims tablahoz nem nyul. A regisztraciok szama a
-- statisztikaban (stats.sql, sheet_export) a profilokbol jon, az nem valtozik;
-- az admin oldal funnel szamlaloi (minden lepes) nullarol indulnak.
-- =====================================================================

-- 1. PROBA: elotte / utana, a vegen rollback
begin;
create temp table elotte on commit drop as
  select esemeny, count(*) as db from public.funnel_esemenyek group by esemeny;
delete from public.funnel_esemenyek;
select json_build_object(
  'elotte', (select json_object_agg(esemeny, db) from elotte),
  'utana', (select count(*) from public.funnel_esemenyek),
  'profilok', (select count(*) from public.profiles),
  'igenylesek', (select count(*) from public.claims)
) as proba;
rollback;

-- 2. ELES (kulon futtatva, a proba utan):
-- delete from public.funnel_esemenyek;
-- select count(*) as maradt from public.funnel_esemenyek;
