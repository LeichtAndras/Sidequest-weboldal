-- =====================================================================
-- Baltadobálás 50% üdvözlő ajándék meghosszabbítása, 2026-12-03. MEG NEM
-- FUTOTT: előtte rollbackes próba (supabase/balta_hosszabbitas_proba.sql),
-- éles csak OK után, MA 23:59 ELŐTT (utána a mostani igénylések lejártak).
--
--   1. Ajánlat (baltadobalas-welcome-2026-11): beváltható és igényelhető
--      2026-12-10 23:59:59-ig. A napok maradnak hétfőtől csütörtökig, így a
--      beváltás nov. 30. - dec. 3. és dec. 7-10. között megy, dec. 4-6. nem
--      (a szerver bevaltas_tilto() a napokat nézi). Keret: 10 összesen, marad.
--   2. Az aktív (be nem váltott, vissza nem adott, még le nem járt)
--      igénylések lejárata: 2026-12-10 23:59:59. A beváltott és a
--      visszaadott marad. Az új igénylés lejárata is dec. 10. (welcome_valasztas:
--      least(..., bevalthato_ig)).
-- A Sheet a következő óránkénti frissítéskor mutatja az új lejáratot.
-- Többször is lefuttatható.
-- =====================================================================

update public.offers
set bevalthato_ig = timestamptz '2026-12-10 23:59:59 Europe/Budapest',
    igenyelheto_ig = timestamptz '2026-12-10 23:59:59 Europe/Budapest'
where nev = 'baltadobalas-welcome-2026-11';

update public.claims c
set lejarat = timestamptz '2026-12-10 23:59:59 Europe/Budapest'
from public.offers o
where o.id = c.offer_id
  and o.nev = 'baltadobalas-welcome-2026-11'
  and c.bevaltva is null
  and c.visszaadva is null
  and c.lejarat > now()
  and c.lejarat < timestamptz '2026-12-10 23:59:59 Europe/Budapest';

-- Ellenőrzés (csak olvas)
select json_build_object(
  'ajanlat', (select json_build_object(
      'bevalthato_ig', to_char(bevalthato_ig at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'),
      'igenyelheto_ig', to_char(igenyelheto_ig at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'),
      'napok', napok, 'keret', keret, 'szabad', public.ajanlat_szabad(id))
    from public.offers where nev = 'baltadobalas-welcome-2026-11'),
  'igenylesek', (select json_agg(json_build_object('kod', c.rovid_kod,
      'lejarat', to_char(c.lejarat at time zone 'Europe/Budapest', 'MM-DD HH24:MI'),
      'allapot', case when c.visszaadva is not null then 'visszaadva' when c.bevaltva is not null then 'beváltva' else 'igényelve' end)
      order by c.igenyelve)
    from public.claims c join public.offers o on o.id = c.offer_id where o.nev = 'baltadobalas-welcome-2026-11')
) as balta_hosszabbitas;
