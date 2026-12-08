-- =====================================================================
-- Padel King drop (offer 31): a fejenkenti ar vezet, a "25%" kikerul,
-- 2026-12-08. ELES 2026-12-08 (korabban: MEG NEM FUTOTT). Elotte rollbackes proba
-- (supabase/foglalas_megosztas_proba.sql vegen), eles csak OK utan.
--
-- Miert: a 3 000 Ft a padelking.hu teli arlistaja szerint (60 perc, hetkoznap
-- 7-17: 13 000 Ft, hetvegen 14 000 Ft) 23%, illetve 21%, nem 25% (Fttv.), es
-- a popuphoz hasonloan mindenhol a fejenkenti ar alljon elol, ne a
-- "3 000 Ft kedvezmény".
--
-- Harom, a latogato altal latott szoveg valtozik:
--   offers.szoveg            (kiemelt hely leirasa, Mai Drop, partner oldal,
--                             az uj igenylesek szovege)
--   offers.feltetel 1. sora  (a 2. es 3. sor valtozatlan)
--   offers.foglalas.lepes
-- A jelveny ("25%") marad: sehol nem latszik (partners.json hideDropBadge),
-- csak a popup sorrendjehez kell. A meglevo igenylesek (claims.szoveg) nem
-- valtoznak.
-- A szoveg a feltetel 1. soranak eleje, igy a drop kartyan nem ismetlodik
-- (DropTetel: feltetelek[0].startsWith(szoveg)).
-- A szamokban nem toro szokoz (U+00A0) all, mint az eddigi szovegekben.
-- Tobbszor is lefuttathato.
-- =====================================================================

update public.offers
set szoveg = '4 fővel 2 500 Ft/főtől a 60 perces játék',
    feltetel = '4 fővel 2 500 Ft/főtől a 60 perces játék. A kedvezmény 90 és 120 percre is jár.'
               || case when strpos(feltetel, E'\n') > 0 then substr(feltetel, strpos(feltetel, E'\n')) else '' end,
    foglalas = jsonb_set(
      foglalas,
      '{lepes}',
      to_jsonb('Foglalásnál a Playtomicon illeszd be a kódot: 3 000 Ft-ot von le a pályadíjból, így 4 fővel 2 500 Ft/főtől jön ki.'::text)
    )
where id = 31
  and partner_slug = 'padel-king-savoya'
  and feltetel not like '4 fővel 2 500 Ft/főtől a 60 perces játék.%';

-- Ellenorzes (csak olvas)
select json_build_object(
  'szoveg', (select szoveg from public.offers where id = 31),
  'feltetel', (select feltetel from public.offers where id = 31),
  'lepes', (select foglalas->>'lepes' from public.offers where id = 31),
  'jelveny', (select jelveny from public.offers where id = 31),
  'maradt_25_szazalek', (select count(*) from public.offers where id = 31
                         and (szoveg || feltetel || coalesce(foglalas->>'lepes', '')) like '%25\%%'),
  -- nem toro szokozzel is (chr(160))
  'maradt_3000_kedvezmeny', (select count(*) from public.offers where id = 31
                             and replace(szoveg || feltetel || coalesce(foglalas->>'lepes', ''), chr(160), ' ') like '%3 000 Ft kedvezmény%')
) as padel_szoveg;
