-- =====================================================================
-- Helyi teszteles kattintasai a kattintasnaplobol, 2026-12-07.
-- A helyi szerver (localhost / 192.168.0.146) 14:55 utan indult, a
-- sidequestbp.hu-szures 16:06 korul kerult be (budapesti ido). Ami ebben
-- az ablakban keletkezett, az a teszteles; elotte es utana valodi latogato.
--
-- 2026-12-07 ~17:00-s olvasas szerint a mai utolso sor 14:33:40-es, az
-- ablakban 0 sor van, tehat ez a torles 0 sort torol. Csak akkor kell, ha
-- az elso (csak olvaso) resz megis mutat sort.
--
-- 1. resz CSAK OLVAS: az ablak sorai.
-- 2. resz TOROL: ugyanezek, egy tranzakcioban; a vegen ROLLBACK all, eles
--    torleshez a rollback helyere commit kell (csak OK utan).
-- =====================================================================

-- 1. Csak olvas
select k.id, k.partner_slug, k.gomb, to_char(k.ido at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI:SS') as ido_bp
from public.kattintasok k
where k.ido >= timestamptz '2026-12-07 14:55:00 Europe/Budapest'
  and k.ido <  timestamptz '2026-12-07 16:10:00 Europe/Budapest'
order by k.ido;

-- 2. Torles (ugyanaz az ablak)
begin;
delete from public.kattintasok k
where k.ido >= timestamptz '2026-12-07 14:55:00 Europe/Budapest'
  and k.ido <  timestamptz '2026-12-07 16:10:00 Europe/Budapest'
returning k.id, k.partner_slug, k.gomb, to_char(k.ido at time zone 'Europe/Budapest', 'HH24:MI:SS') as ido_bp;
rollback;
